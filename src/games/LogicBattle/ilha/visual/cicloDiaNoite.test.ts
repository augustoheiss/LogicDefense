import { BIOMA_VISUAL_CATALOG } from './biomaVisualCatalog'
import { estadoDiaNoite } from './cicloDiaNoite'

function assert(condicao: unknown, mensagem: string): asserts condicao {
  if (!condicao) throw new Error(mensagem)
}

export function run(): void {
  // 1) Rollback I1: ativo=false devolve cores e intensidades idênticas ao catálogo do bioma
  const cat = BIOMA_VISUAL_CATALOG.clareira
  const off = estadoDiaNoite('clareira', 280, { ativo: false, duracaoCicloSeg: 360 })
  assert(off.fase === 'dia' && off.fatorNoite === 0, 'chave desligada deve travar no dia')
  assert(off.corCeuTopo === cat.ceuTopo && off.intensidadeSol === cat.intensidadeSol, 'chave desligada preserva catálogo exato')

  // 2) Progressão das 4 fases em ciclo de 360 s
  const dia = estadoDiaNoite('clareira', 60, { ativo: true, duracaoCicloSeg: 360 })
  const tarde = estadoDiaNoite('clareira', 208, { ativo: true, duracaoCicloSeg: 360 })
  const noite = estadoDiaNoite('clareira', 275, { ativo: true, duracaoCicloSeg: 360 })
  const alvorada = estadoDiaNoite('clareira', 340, { ativo: true, duracaoCicloSeg: 360 })

  assert(dia.fase === 'dia' && dia.fatorNoite === 0, `esperava dia em t=60, veio ${dia.fase}`)
  assert(tarde.fase === 'entardecer' && tarde.fatorCrepusculo > 0.5, `esperava entardecer em t=208, veio ${tarde.fase} (crep=${tarde.fatorCrepusculo})`)
  assert(noite.fase === 'noite' && noite.fatorNoite > 0.95, `esperava noite em t=275, veio ${noite.fase} (noite=${noite.fatorNoite})`)
  assert(alvorada.fase === 'amanhecer', `esperava amanhecer em t=340, veio ${alvorada.fase}`)

  // 3) Invariante R1 (legibilidade noturna garantida em todos os biomas e instantes)
  for (let t = 0; t <= 720; t += 10) {
    const e = estadoDiaNoite('bosque', t, { ativo: true, duracaoCicloSeg: 360 })
    assert(e.intensidadeSol >= 0.46, `luz lunar abaixo do piso R1 em t=${t}: ${e.intensidadeSol}`)
    assert(e.intensidadeHemisf >= 0.38, `hemisférica abaixo do piso R1 em t=${t}: ${e.intensidadeHemisf}`)
    assert(e.fatorVisaoNoturna >= 0.75 && e.fatorVisaoNoturna <= 1, `fatorVisaoNoturna fora da faixa: ${e.fatorVisaoNoturna}`)
  }

  // 4) Contador de dias avança após 360 s
  const dia2 = estadoDiaNoite('serra_ouro', 400, { ativo: true, duracaoCicloSeg: 360 })
  assert(dia2.numeroDia === 2, `esperava numeroDia=2 em t=400, veio ${dia2.numeroDia}`)
}
