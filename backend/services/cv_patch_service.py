"""
cv_patch_service.py — Motor de Edicao Cirurgica Semantica (Semantic Path Pointer Patch) + Fact Gate
====================================================================================================
Permite que agentes de IA alterem 1 bullet, 1 titulo, a ordem de secoes ou 1 design token sem
reescrever 300 linhas de YAML (economizando > 90% de tokens e reduzindo risco de alucinacao).

Ponteiros suportados:
- `/basics/label`
- `/basics/summary`
- `/work/0/highlights/1`
- `/work/[name='Nubank']/highlights/0`  (predicado semantico resiliente a reordenacao!)
- `/skills/[name='Arquitetura & Backend']/keywords`
- `/design/colorAccent`, `/design/marginMm`, `/design/density`, `/design/fontHeading`
"""

import copy
import re
from typing import Any, Dict, List, Optional, Tuple

import yaml

from services.cv_smart_pdf_service import _sanitize_design_dict
from services.cv_yaml_pdf_renderer import compute_ats_audit_python, parse_cv_yaml_strict

PREDICATE_RE = re.compile(r"^\[([A-Za-z0-9_]+)\s*=\s*['\"](.+?)['\"]\]$")
METRIC_EXTRACT_RE = re.compile(
    r"(?:US\$|R\$|\$|€)\s?\d+(?:[.,]\d+)?\s?(?:k|m|mi|mil|b)?|\b\d+(?:[.,]\d+)?\s?(?:%|k|m|x|ms|s|tps|rps)\b",
    re.IGNORECASE,
)
YEAR_RE = re.compile(r"\b(?:19|20)\d{2}\b")


def _split_pointer(path: str) -> List[str]:
    clean = (path or "").strip()
    if not clean.startswith("/"):
        raise ValueError(f"Ponteiro invalido '{path}': deve comecar com '/'.")
    return [seg for seg in clean.lstrip("/").split("/") if seg != ""]


def _resolve_container_and_key(root: Any, segments: List[str]) -> Tuple[Any, Any]:
    curr = root
    for i, seg in enumerate(segments[:-1]):
        if isinstance(curr, list):
            pm = PREDICATE_RE.match(seg)
            if pm:
                field, expected = pm.group(1), pm.group(2).lower()
                found = None
                for item in curr:
                    if isinstance(item, dict) and expected in str(item.get(field) or item.get("company") or "").lower():
                        found = item
                        break
                if found is None:
                    raise ValueError(f"Nenhum item encontrado para predicado '{seg}'.")
                curr = found
            else:
                idx = int(seg)
                curr = curr[idx]
        elif isinstance(curr, dict):
            if seg not in curr:
                curr[seg] = {}
            curr = curr[seg]
        else:
            raise ValueError(f"Nao foi possivel navegar por '{seg}' no segmento {i}.")

    last = segments[-1]
    if isinstance(curr, list):
        pm = PREDICATE_RE.match(last)
        if pm:
            field, expected = pm.group(1), pm.group(2).lower()
            for idx, item in enumerate(curr):
                if isinstance(item, dict) and expected in str(item.get(field) or item.get("company") or "").lower():
                    return curr, idx
            raise ValueError(f"Nenhum item encontrado para predicado final '{last}'.")
        return curr, int(last)
    return curr, last


def _run_fact_gate(vault_obj: Dict[str, Any], patched_obj: Dict[str, Any]) -> Dict[str, Any]:
    """
    Verifica contra a fonte factual (Master Vault ou YAML base) se o patch nao inventou
    empresas novas, anos inexistentes ou metricas quantitativas ausentes.
    """
    vault_dump = yaml.safe_dump(vault_obj, allow_unicode=True)
    vault_employers = {
        str(w.get("company") or w.get("name") or "").strip().lower()
        for w in (vault_obj.get("work") or [])
        if isinstance(w, dict) and (w.get("company") or w.get("name"))
    }
    vault_years = set(YEAR_RE.findall(vault_dump))
    vault_metrics = {m.lower().replace(" ", "") for m in METRIC_EXTRACT_RE.findall(vault_dump)}

    violations: List[Dict[str, str]] = []
    for w in patched_obj.get("work") or []:
        if not isinstance(w, dict):
            continue
        emp = str(w.get("company") or w.get("name") or "").strip()
        if emp and vault_employers and emp.lower() not in vault_employers:
            violations.append({"code": "UNVERIFIED_EMPLOYER", "detail": f"Empresa '{emp}' ausente no Master Vault."})
        for dk in ("startDate", "endDate"):
            for yr in YEAR_RE.findall(str(w.get(dk) or "")):
                if vault_years and yr not in vault_years:
                    violations.append({"code": "UNVERIFIED_DATE", "detail": f"Ano '{yr}' em {dk} ausente no Master Vault."})
        for h in w.get("highlights") or []:
            for met in METRIC_EXTRACT_RE.findall(str(h)):
                norm = met.lower().replace(" ", "")
                if norm not in vault_metrics:
                    violations.append({"code": "UNVERIFIED_METRIC", "detail": f"Metrica '{met}' nao comprovada no Master Vault."})

    return {"passed": len(violations) == 0, "violations": violations}


def apply_semantic_patches(
    yaml_str: str,
    operations: List[Dict[str, Any]],
    current_design: Optional[Dict[str, Any]] = None,
    job_description: Optional[str] = None,
    master_vault_yaml: Optional[str] = None,
    strict_fact_gate: bool = False,
) -> Dict[str, Any]:
    """
    Aplica lista de patches cirurgicos sobre o YAML + design tokens, valida Fact Gate e
    recalcula o delta de score ATS (< 5ms).
    """
    cv_before = parse_cv_yaml_strict(yaml_str)
    ats_before = compute_ats_audit_python(yaml_str, job_description)

    cv_after = copy.deepcopy(cv_before)
    design_after = _sanitize_design_dict(current_design or {})
    applied_log: List[str] = []

    for idx, op_spec in enumerate(operations):
        if not isinstance(op_spec, dict):
            raise ValueError(f"Operacao #{idx} invalida: esperado objeto JSON.")
        op = str(op_spec.get("op") or "set").strip().lower()
        path = str(op_spec.get("path") or "").strip()
        value = op_spec.get("value")

        if op == "set_design_tokens" and isinstance(value, dict):
            design_after.update(_sanitize_design_dict(value))
            applied_log.append(f"set_design_tokens({', '.join(sorted(value.keys()))})")
            continue

        if op == "reorder_sections" and isinstance(value, list):
            reordered: Dict[str, Any] = {}
            for k in value:
                if k in cv_after:
                    reordered[k] = cv_after[k]
            for k, v in cv_after.items():
                if k not in reordered:
                    reordered[k] = v
            cv_after = reordered
            applied_log.append(f"reorder_sections({', '.join(str(x) for x in value)})")
            continue

        if path.startswith("/design/"):
            dkey = path[len("/design/"):].strip("/")
            sanitized = _sanitize_design_dict({dkey: value})
            if not sanitized:
                raise ValueError(f"Design token invalido ou rejeitado: '{dkey}' = {value!r}")
            design_after.update(sanitized)
            applied_log.append(f"design.{dkey} = {sanitized[dkey]}")
            continue

        segs = _split_pointer(path)
        container, key = _resolve_container_and_key(cv_after, segs)

        if op in ("set", "replace", "replace_bullet"):
            if isinstance(container, list):
                container[int(key)] = value
            elif isinstance(container, dict):
                container[str(key)] = value
            else:
                raise ValueError(f"Destino invalido para '{op}' em '{path}'.")
            applied_log.append(f"{op} {path}")
        elif op == "append":
            target = container[key] if isinstance(container, (dict, list)) and (key in container if isinstance(container, dict) else 0 <= int(key) < len(container)) else None
            if target is None and isinstance(container, dict):
                container[str(key)] = [value]
            elif isinstance(target, list):
                target.append(value)
            else:
                raise ValueError(f"Destino '{path}' nao e uma lista para operacao 'append'.")
            applied_log.append(f"append {path}")
        elif op == "remove":
            if isinstance(container, list):
                container.pop(int(key))
            elif isinstance(container, dict) and str(key) in container:
                del container[str(key)]
            else:
                raise ValueError(f"Chave inexistente para 'remove' em '{path}'.")
            applied_log.append(f"remove {path}")
        else:
            raise ValueError(f"Operacao nao suportada: '{op}'. Use set, replace_bullet, append, remove, reorder_sections ou set_design_tokens.")

    fact_gate_ref = parse_cv_yaml_strict(master_vault_yaml) if master_vault_yaml else cv_before
    fact_gate = _run_fact_gate(fact_gate_ref, cv_after)
    if strict_fact_gate and not fact_gate["passed"]:
        raise ValueError(
            "Anti-Hallucination Fact Gate bloqueou o patch: "
            + "; ".join(f"{v['code']} ({v['detail']})" for v in fact_gate["violations"])
        )

    updated_yaml = yaml.safe_dump(cv_after, allow_unicode=True, sort_keys=False, width=100)
    ats_after = compute_ats_audit_python(updated_yaml, job_description)

    return {
        "updatedYaml": updated_yaml,
        "updatedDesign": design_after,
        "appliedOps": applied_log,
        "atsBefore": ats_before["overallScore"],
        "atsAfter": ats_after["overallScore"],
        "atsDelta": ats_after["overallScore"] - ats_before["overallScore"],
        "factGate": fact_gate,
    }
