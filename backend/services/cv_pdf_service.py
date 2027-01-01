"""
cv_pdf_service.py — Serviço Headless de Exportação Direta de PDF via Playwright Chromium
========================================================================================
Compila snapshots HTML autocontidos (ou o bundle React local em modo YAML->PDF)
em documentos PDF vetoriais de alta fidelidade utilizando Chromium Headless com:
- Tagged PDF (PDF/UA-1 para máxima acessibilidade e pontuação ATS)
- Blindagem SSRF por resolução DNS + validação estrita de IP global (ipaddress)
- Execução sem JavaScript para HTML não-confiável (java_script_enabled=False)
- Semáforo com timeout defensivo e singletons vinculados ao event loop ativo
"""

import asyncio
import ipaddress
import logging
import os
import socket
import time
from urllib.parse import urlparse
from typing import Callable, Optional, TYPE_CHECKING

if TYPE_CHECKING:
    from playwright.async_api import Browser, Playwright  # type: ignore
else:
    Browser = object
    Playwright = object

try:
    from playwright.async_api import async_playwright  # type: ignore
    PLAYWRIGHT_AVAILABLE = True
except ImportError:
    async_playwright = None  # type: ignore
    PLAYWRIGHT_AVAILABLE = False

log = logging.getLogger("cv-maker-pdf-service")

_BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "metadata.google.internal",
    "metadata.goog",
    "metadata",
    "instance-data",
    "169.254.169.254",
    "0.0.0.0",
    "::1",
    "::",
}


def is_url_safe_for_headless(url: str) -> bool:
    """
    Valida estritamente uma URL contra vetores de SSRF:
    - Permite `data:` e `about:blank` (recursos inline).
    - Exige esquema `http` ou `https`.
    - Bloqueia hostnames internos/metadados de nuvem.
    - Resolve o hostname via DNS e exige que TODOS os IPs retornados sejam
      endereços globais roteáveis (`ip.is_global`), bloqueando RFC1918 (10/8, 172.16/12,
      192.168/16), loopback (127/8, ::1), IPv6-mapped IPv4 (::ffff:127.0.0.1),
      link-local/cloud metadata (169.254/16, fe80::/10), IPs decimais/hex e multicast.
    """
    if not url:
        return False

    lower_url = url.strip().lower()
    if lower_url == "about:blank" or lower_url.startswith("data:") or lower_url.startswith("blob:"):
        return True

    try:
        parsed = urlparse(url)
    except Exception:
        return False

    if parsed.scheme not in ("http", "https"):
        return False

    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    if not hostname:
        return False

    if hostname in _BLOCKED_HOSTNAMES or hostname.endswith(".internal") or hostname.endswith(".local") or hostname.endswith(".localhost"):
        return False

    # Tentativa direta como literal IP (incluindo IPv4, IPv6 e IPv6-mapped IPv4)
    try:
        ip_obj = ipaddress.ip_address(hostname)
        if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped:
            ip_obj = ip_obj.ipv4_mapped
        return bool(ip_obj.is_global and not ip_obj.is_private and not ip_obj.is_loopback and not ip_obj.is_link_local and not ip_obj.is_multicast and not ip_obj.is_reserved and not ip_obj.is_unspecified)
    except ValueError:
        pass

    # Detecta IPs em formato inteiro/hex/octal puro (ex: http://2130706433/ ou http://0x7f000001/ ou http://0/)
    if hostname.isdigit() or hostname.startswith("0x"):
        return False

    # Resolução DNS real: TODOS os endereços resolvidos devem ser globais
    try:
        addr_infos = socket.getaddrinfo(hostname, parsed.port or (443 if parsed.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
        if not addr_infos:
            return False
        for info in addr_infos:
            raw_ip = info[4][0]
            ip_obj = ipaddress.ip_address(raw_ip)
            if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped:
                ip_obj = ip_obj.ipv4_mapped
            if not (ip_obj.is_global and not ip_obj.is_private and not ip_obj.is_loopback and not ip_obj.is_link_local and not ip_obj.is_multicast and not ip_obj.is_reserved and not ip_obj.is_unspecified):
                return False
        return True
    except Exception:
        # Falha de DNS ou host inexistente -> bloqueia por padrão (fail-closed)
        return False


class PlaywrightPDFService:
    """
    Gerenciador singleton loop-aware de Chromium Headless para geração vetorial determinística de PDFs.
    Inclui controle configurável de concorrência (`MAX_CONCURRENT_PDF`) e encerramento automático
    por ociosidade (`PLAYWRIGHT_IDLE_TTL_SECONDS`, padrão 300s; 0 desativa) para preservar RAM em VPS.
    """
    _playwright: Optional[Playwright] = None
    _browser: Optional[Browser] = None
    _lock: Optional[asyncio.Lock] = None
    _render_semaphore: Optional[asyncio.Semaphore] = None
    _loop: Optional[asyncio.AbstractEventLoop] = None
    _last_used_at: float = 0.0
    _active_renders: int = 0
    _idle_reaper_task: Optional[asyncio.Task] = None

    @classmethod
    def _get_max_concurrent(cls) -> int:
        try:
            return max(1, int(os.getenv("MAX_CONCURRENT_PDF", "2")))
        except ValueError:
            return 2

    @classmethod
    def _get_idle_ttl_seconds(cls) -> float:
        try:
            return max(0.0, float(os.getenv("PLAYWRIGHT_IDLE_TTL_SECONDS", "300")))
        except ValueError:
            return 300.0

    @classmethod
    def _ensure_loop_primitives(cls) -> None:
        running_loop = asyncio.get_running_loop()
        if cls._loop is not running_loop:
            # Novo event loop detectado (ex: testes sequenciais ou reload): reinicia primitivas com segurança
            cls._loop = running_loop
            cls._lock = asyncio.Lock()
            cls._render_semaphore = asyncio.Semaphore(cls._get_max_concurrent())
            cls._browser = None
            cls._playwright = None
            cls._active_renders = 0
            cls._last_used_at = 0.0
            cls._idle_reaper_task = None

    @classmethod
    def _touch_and_schedule_reaper(cls) -> None:
        cls._last_used_at = time.monotonic()
        ttl = cls._get_idle_ttl_seconds()
        if ttl <= 0:
            return
        if cls._idle_reaper_task is None or cls._idle_reaper_task.done():
            cls._idle_reaper_task = asyncio.create_task(cls._idle_reaper_loop())

    @classmethod
    async def _idle_reaper_loop(cls) -> None:
        """Fecha o Chromium Headless automaticamente após janela de ociosidade sem renders ativos."""
        try:
            while True:
                ttl = cls._get_idle_ttl_seconds()
                if ttl <= 0:
                    return
                await asyncio.sleep(min(ttl, 30.0))
                if cls._browser is None and cls._playwright is None:
                    return
                if cls._active_renders > 0:
                    continue
                idle_for = time.monotonic() - cls._last_used_at
                if idle_for >= ttl:
                    log.info(
                        "[PlaywrightPDF] Ocioso há %.0fs (TTL=%.0fs). Encerrando Chromium para liberar RAM.",
                        idle_for,
                        ttl,
                    )
                    await cls.close(cancel_reaper=False)
                    return
        except asyncio.CancelledError:
            return
        except Exception as exc:
            log.warning("[PlaywrightPDF] Erro no idle reaper: %s", exc)

    @classmethod
    def _get_lock(cls) -> asyncio.Lock:
        cls._ensure_loop_primitives()
        assert cls._lock is not None
        return cls._lock

    @classmethod
    def _get_render_semaphore(cls) -> asyncio.Semaphore:
        cls._ensure_loop_primitives()
        assert cls._render_semaphore is not None
        return cls._render_semaphore

    @classmethod
    async def get_browser(cls) -> Browser:
        if not PLAYWRIGHT_AVAILABLE or async_playwright is None:
            raise RuntimeError(
                "O pacote 'playwright' não está disponível no interpretador ativo. "
                "Execute no terminal: pip install playwright && playwright install chromium"
            )

        lock = cls._get_lock()
        async with lock:
            is_healthy = False
            if cls._browser is not None:
                try:
                    is_healthy = bool(cls._browser.is_connected())
                except Exception:
                    is_healthy = False

            if not is_healthy:
                # Limpa referências órfãs antes de reiniciar
                cls._browser = None
                if cls._playwright is None:
                    cls._playwright = await async_playwright().start()
                log.info("[PlaywrightPDF] Inicializando Chromium Headless...")
                launch_args = [
                    "--no-sandbox",
                    "--disable-setuid-sandbox",
                    "--disable-dev-shm-usage",
                    "--disable-accelerated-2d-canvas",
                    "--no-first-run",
                    "--no-zygote",
                    "--disable-gpu",
                    "--disable-extensions",
                    "--disable-default-apps",
                    "--mute-audio",
                    "--no-default-browser-check",
                    "--disable-background-networking",
                    "--disable-background-timer-throttling",
                    "--disable-backgrounding-occluded-windows",
                    "--disable-breakpad",
                    "--disable-sync",
                    "--metrics-recording-only",
                ]
                try:
                    cls._browser = await cls._playwright.chromium.launch(
                        headless=True,
                        args=launch_args
                    )
                except Exception as launch_err:
                    log.error(
                        "[PlaywrightPDF] Falha ao iniciar Chromium Headless (auto-instalação em runtime desativada por segurança): %s",
                        launch_err,
                    )
                    raise launch_err
                log.info("[PlaywrightPDF] Chromium Headless inicializado com sucesso.")
            cls._touch_and_schedule_reaper()
            return cls._browser

    @classmethod
    async def warmup(cls):
        """Pré-aquece o Chromium Headless em background para garantir disponibilidade imediata."""
        try:
            log.info("[PlaywrightPDF] Iniciando pré-aquecimento do Chromium Headless...")
            await cls.get_browser()
            log.info("[PlaywrightPDF] Chromium Headless pré-aquecido com sucesso.")
        except Exception as e:
            log.warning(f"[PlaywrightPDF] Aviso no pré-aquecimento do Chromium: {e}")

    @classmethod
    def build_local_static_route_handler(cls) -> Callable:
        """
        Resolve exclusivamente assets locais confiáveis (`/fonts/*`, `/cv-backgrounds/*`)
        diretamente do disco (com confinamento via `realpath` + `commonpath`), sem jamais
        abrir conexões de rede externas ou internas (bloqueio total de SSRF/Redirect/DNS Rebinding).
        """
        import mimetypes
        from urllib.parse import unquote

        repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        allowed_roots = []
        for cand in (
            os.getenv("CV_FRONTEND_DIST_DIR", "").strip(),
            os.path.join(repo_root, "dist"),
            os.path.join(repo_root, "public"),
            os.path.join(os.path.dirname(__file__), "..", "dist"),
        ):
            if cand and os.path.isdir(cand):
                real = os.path.realpath(cand)
                if real not in allowed_roots:
                    allowed_roots.append(real)

        allowed_hosts = {"heisslab.com.br", "www.heisslab.com.br", "cv.local"}
        allowed_prefixes = ("fonts/", "cv-backgrounds/")

        async def _local_static_handler(route) -> bool:
            req_url = route.request.url
            try:
                parsed = urlparse(req_url)
            except Exception:
                return False
            if parsed.scheme not in ("http", "https"):
                return False
            host = (parsed.hostname or "").strip().lower().rstrip(".")
            if host not in allowed_hosts:
                return False
            rel = unquote((parsed.path or "").lstrip("/"))
            if not any(rel.startswith(p) for p in allowed_prefixes):
                return False
            norm_rel = os.path.normpath(rel).lstrip("\\/")
            if norm_rel.startswith("..") or os.path.isabs(norm_rel):
                await route.abort()
                return True
            for base_real in allowed_roots:
                candidate = os.path.realpath(os.path.join(base_real, norm_rel))
                if os.path.commonpath([base_real, candidate]) == base_real and os.path.isfile(candidate):
                    ctype, _ = mimetypes.guess_type(candidate)
                    if candidate.endswith(".woff2"):
                        ctype = "font/woff2"
                    with open(candidate, "rb") as fh:
                        await route.fulfill(body=fh.read(), content_type=ctype or "application/octet-stream")
                    return True
            await route.abort()
            return True

        return _local_static_handler

    @classmethod
    async def render_pdf_from_html(
        cls,
        html_content: str,
        wait_for_fonts: bool = True,
        timeout_ms: int = 20000,
        page_format: Optional[str] = None,
        page_width: Optional[str] = None,
        page_height: Optional[str] = None,
        allow_javascript: bool = False,
        offline_only: bool = True,
        custom_route_handler: Optional[Callable] = None,
    ) -> bytes:
        """
        Renderiza um HTML completo em PDF vetorial com alta definição, geometria euclidiana
        e suporte a Tagged PDF (PDF/UA-1 para máxima acessibilidade e pontuação ATS).

        Segurança padrão:
        - `allow_javascript=False` desativa execução de <script> arbitrário em HTML externo.
        - Todas as requisições externas passam por `is_url_safe_for_headless` (bloqueando SSRF).
        - Aquisição do semáforo e `page.pdf()` possuem timeouts defensivos contra DoS.
        """
        sem = cls._get_render_semaphore()
        try:
            await asyncio.wait_for(sem.acquire(), timeout=15.0)
        except asyncio.TimeoutError:
            raise TimeoutError("Fila de renderização PDF temporariamente saturada. Tente novamente em instantes.")

        try:
            cls._active_renders += 1
            cls._touch_and_schedule_reaper()
            browser = await cls.get_browser()
            context = await browser.new_context(
                viewport={"width": 1240, "height": 1754},
                device_scale_factor=1,
                java_script_enabled=allow_javascript,
            )
            page = await context.new_page()
            try:
                # 0. Bloqueio SSRF estrito (fail-closed com resolução DNS + validação IP global)
                async def _ssrf_guard(route):
                    req_url = route.request.url
                    if custom_route_handler is not None:
                        handled = await custom_route_handler(route)
                        if handled:
                            return
                    if offline_only:
                        if req_url.startswith(("data:", "blob:", "about:")):
                            await route.continue_()
                        else:
                            await route.abort()
                        return
                    safe = await asyncio.to_thread(is_url_safe_for_headless, req_url)
                    if not safe:
                        log.warning(f"[PlaywrightPDF] SSRF bloqueado pelo guard: {req_url[:140]}")
                        await route.abort()
                    else:
                        await route.continue_()

                await page.route("**/*", _ssrf_guard)

                # 1. Configurar emulação de mídia de impressão (@media print)
                await page.emulate_media(media="print")

                # 2. Carregar o HTML autocontido com domcontentloaded (instantâneo para snapshots)
                await page.set_content(
                    html_content,
                    wait_until="domcontentloaded",
                    timeout=timeout_ms
                )

                # 3. Aguardar fontes nativas e da web com timeout defensivo de 2.5s
                if wait_for_fonts and allow_javascript:
                    try:
                        await asyncio.wait_for(
                            page.evaluate("() => document.fonts ? document.fonts.ready : Promise.resolve()"),
                            timeout=2.5
                        )
                    except Exception as font_err:
                        log.warning(f"[PlaywrightPDF] fonts.ready concluído por timeout de segurança ou fallback: {font_err}")

                # 4. Pequeno delay para acomodação de micro-layouts e CSS flex/grid
                await asyncio.sleep(0.08)

                # 5. Parâmetros de geração nativa do PDF via CDP (com timeout anti-DoS de 15s)
                pdf_kwargs: dict = {
                    "print_background": True,
                    "prefer_css_page_size": True,
                    "margin": {"top": "0mm", "right": "0mm", "bottom": "0mm", "left": "0mm"},
                    "tagged": True  # Tagged PDF para máxima pontuação em parsers ATS / PDF/UA-1
                }

                if page_width and page_height:
                    pdf_kwargs["width"] = page_width
                    pdf_kwargs["height"] = page_height
                elif page_format and page_format.lower() in ("a4", "a3", "a5", "letter", "legal", "tabloid"):
                    pdf_kwargs["format"] = page_format.upper()

                pdf_bytes = await asyncio.wait_for(page.pdf(**pdf_kwargs), timeout=15.0)

                # 6. Pós-processamento de conformidade com pikepdf (se disponível)
                try:
                    import io
                    import pikepdf  # type: ignore
                    with pikepdf.open(io.BytesIO(pdf_bytes)) as pdf:
                        if "/MarkInfo" not in pdf.Root:
                            pdf.Root.MarkInfo = pikepdf.Dictionary(Marked=True)
                        else:
                            pdf.Root.MarkInfo.Marked = True
                        out_io = io.BytesIO()
                        pdf.save(out_io)
                        pdf_bytes = out_io.getvalue()
                except ImportError:
                    pass
                except Exception as pike_err:
                    log.warning(f"[PlaywrightPDF] pikepdf post-processing ignorado: {pike_err}")

                log.info(f"[PlaywrightPDF] PDF gerado com sucesso: {len(pdf_bytes)} bytes.")
                return pdf_bytes
            except Exception as e:
                log.error(f"[PlaywrightPDF] Erro ao renderizar PDF: {e}", exc_info=True)
                raise e
            finally:
                try:
                    await page.close()
                except Exception:
                    pass
                try:
                    await context.close()
                except Exception:
                    pass
                import gc
                gc.collect()
        finally:
            cls._active_renders = max(0, cls._active_renders - 1)
            cls._last_used_at = time.monotonic()
            sem.release()

    @classmethod
    async def close(cls, cancel_reaper: bool = True):
        """Finaliza os processos do Chromium e Playwright."""
        if cancel_reaper and cls._idle_reaper_task is not None and not cls._idle_reaper_task.done():
            cls._idle_reaper_task.cancel()
        cls._idle_reaper_task = None
        try:
            lock = cls._get_lock()
        except RuntimeError:
            cls._browser = None
            cls._playwright = None
            return
        async with lock:
            if cls._browser:
                log.info("[PlaywrightPDF] Encerrando Chromium...")
                try:
                    await cls._browser.close()
                except Exception:
                    pass
                cls._browser = None
            if cls._playwright:
                log.info("[PlaywrightPDF] Parando Playwright...")
                try:
                    await cls._playwright.stop()
                except Exception:
                    pass
                cls._playwright = None
