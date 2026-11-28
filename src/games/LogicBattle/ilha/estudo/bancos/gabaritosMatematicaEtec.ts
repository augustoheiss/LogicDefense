/**
 * Gabarito oficial de Matematica do Vestibulinho ETEC (Centro Paula Souza).
 *
 * Letras lidas diretamente dos PDFs de gabarito oficiais no acervo local.
 * Questao anulada fica com letra 'anulada' e nao entra no jogo.
 */
import type { LetraOuAnulada } from './gabaritosMatematicaEnem'

export type FonteGabaritoEtec = 'pdf_etec_local' | 'imagem_conferida' | 'conferido_matematicamente'

export interface GabaritoMatematicaEtec {
  readonly provaCodigo: string
  readonly ano: number
  readonly semestre: 1 | 2
  readonly questao: number
  readonly letra: LetraOuAnulada
  readonly fonte: FonteGabaritoEtec
}

export const GABARITOS_MATEMATICA_ETEC: readonly GabaritoMatematicaEtec[] = [
  // ETEC 2016 · 1º Semestre (Onda 4A)
  { provaCodigo: '2016-1', ano: 2016, semestre: 1, questao: 6, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-1', ano: 2016, semestre: 1, questao: 11, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-1', ano: 2016, semestre: 1, questao: 12, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-1', ano: 2016, semestre: 1, questao: 19, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-1', ano: 2016, semestre: 1, questao: 21, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-1', ano: 2016, semestre: 1, questao: 29, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-1', ano: 2016, semestre: 1, questao: 31, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-1', ano: 2016, semestre: 1, questao: 36, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-1', ano: 2016, semestre: 1, questao: 41, letra: 'D', fonte: 'pdf_etec_local' },

  // ETEC 2016 · 2º Semestre (3 legadas + 9 Onda 4A)
  { provaCodigo: '2016-2', ano: 2016, semestre: 2, questao: 7, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-2', ano: 2016, semestre: 2, questao: 9, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-2', ano: 2016, semestre: 2, questao: 12, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-2', ano: 2016, semestre: 2, questao: 14, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-2', ano: 2016, semestre: 2, questao: 18, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-2', ano: 2016, semestre: 2, questao: 26, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-2', ano: 2016, semestre: 2, questao: 27, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-2', ano: 2016, semestre: 2, questao: 29, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-2', ano: 2016, semestre: 2, questao: 35, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-2', ano: 2016, semestre: 2, questao: 38, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-2', ano: 2016, semestre: 2, questao: 47, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2016-2', ano: 2016, semestre: 2, questao: 49, letra: 'E', fonte: 'pdf_etec_local' },

  // ETEC 2017 · 1º Semestre (3 legadas + 7 Onda 4A)
  { provaCodigo: '2017-1', ano: 2017, semestre: 1, questao: 3, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-1', ano: 2017, semestre: 1, questao: 9, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-1', ano: 2017, semestre: 1, questao: 10, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-1', ano: 2017, semestre: 1, questao: 12, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-1', ano: 2017, semestre: 1, questao: 22, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-1', ano: 2017, semestre: 1, questao: 29, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-1', ano: 2017, semestre: 1, questao: 36, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-1', ano: 2017, semestre: 1, questao: 37, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-1', ano: 2017, semestre: 1, questao: 42, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-1', ano: 2017, semestre: 1, questao: 48, letra: 'E', fonte: 'pdf_etec_local' },

  // ETEC 2017 · 2º Semestre (1 legada + 10 Onda 4B; Q30 e Q31 anuladas)
  { provaCodigo: '2017-2', ano: 2017, semestre: 2, questao: 9, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-2', ano: 2017, semestre: 2, questao: 20, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-2', ano: 2017, semestre: 2, questao: 24, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-2', ano: 2017, semestre: 2, questao: 26, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-2', ano: 2017, semestre: 2, questao: 27, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-2', ano: 2017, semestre: 2, questao: 29, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-2', ano: 2017, semestre: 2, questao: 32, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-2', ano: 2017, semestre: 2, questao: 34, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-2', ano: 2017, semestre: 2, questao: 35, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-2', ano: 2017, semestre: 2, questao: 36, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2017-2', ano: 2017, semestre: 2, questao: 44, letra: 'D', fonte: 'pdf_etec_local' },

  // ETEC 2018 · 1º Semestre (13 Onda 4B)
  { provaCodigo: '2018-1', ano: 2018, semestre: 1, questao: 8, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-1', ano: 2018, semestre: 1, questao: 9, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-1', ano: 2018, semestre: 1, questao: 10, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-1', ano: 2018, semestre: 1, questao: 11, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-1', ano: 2018, semestre: 1, questao: 14, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-1', ano: 2018, semestre: 1, questao: 19, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-1', ano: 2018, semestre: 1, questao: 21, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-1', ano: 2018, semestre: 1, questao: 36, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-1', ano: 2018, semestre: 1, questao: 37, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-1', ano: 2018, semestre: 1, questao: 39, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-1', ano: 2018, semestre: 1, questao: 41, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-1', ano: 2018, semestre: 1, questao: 42, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-1', ano: 2018, semestre: 1, questao: 46, letra: 'E', fonte: 'pdf_etec_local' },

  // ETEC 2018 · 2º Semestre (2 legadas + 8 Onda 4B)
  { provaCodigo: '2018-2', ano: 2018, semestre: 2, questao: 16, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-2', ano: 2018, semestre: 2, questao: 22, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-2', ano: 2018, semestre: 2, questao: 23, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-2', ano: 2018, semestre: 2, questao: 27, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-2', ano: 2018, semestre: 2, questao: 31, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-2', ano: 2018, semestre: 2, questao: 32, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-2', ano: 2018, semestre: 2, questao: 36, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-2', ano: 2018, semestre: 2, questao: 40, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-2', ano: 2018, semestre: 2, questao: 42, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2018-2', ano: 2018, semestre: 2, questao: 43, letra: 'E', fonte: 'pdf_etec_local' },

  // ETEC 2019 · 1º Semestre (2 legadas + 9 Onda 4C)
  { provaCodigo: '2019-1', ano: 2019, semestre: 1, questao: 5, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-1', ano: 2019, semestre: 1, questao: 12, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-1', ano: 2019, semestre: 1, questao: 19, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-1', ano: 2019, semestre: 1, questao: 27, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-1', ano: 2019, semestre: 1, questao: 34, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-1', ano: 2019, semestre: 1, questao: 36, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-1', ano: 2019, semestre: 1, questao: 40, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-1', ano: 2019, semestre: 1, questao: 44, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-1', ano: 2019, semestre: 1, questao: 47, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-1', ano: 2019, semestre: 1, questao: 48, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-1', ano: 2019, semestre: 1, questao: 49, letra: 'C', fonte: 'pdf_etec_local' },

  // ETEC 2019 · 2º Semestre (11 Onda 4C)
  { provaCodigo: '2019-2', ano: 2019, semestre: 2, questao: 3, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-2', ano: 2019, semestre: 2, questao: 5, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-2', ano: 2019, semestre: 2, questao: 11, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-2', ano: 2019, semestre: 2, questao: 20, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-2', ano: 2019, semestre: 2, questao: 21, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-2', ano: 2019, semestre: 2, questao: 22, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-2', ano: 2019, semestre: 2, questao: 25, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-2', ano: 2019, semestre: 2, questao: 34, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-2', ano: 2019, semestre: 2, questao: 37, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-2', ano: 2019, semestre: 2, questao: 40, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2019-2', ano: 2019, semestre: 2, questao: 46, letra: 'E', fonte: 'pdf_etec_local' },

  // ETEC 2020 · 1º Semestre (1 legada + 10 Onda 4C; Q23 anulada oficialmente pelo CPS)
  { provaCodigo: '2020-1', ano: 2020, semestre: 1, questao: 1, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2020-1', ano: 2020, semestre: 1, questao: 8, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2020-1', ano: 2020, semestre: 1, questao: 15, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2020-1', ano: 2020, semestre: 1, questao: 22, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2020-1', ano: 2020, semestre: 1, questao: 27, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2020-1', ano: 2020, semestre: 1, questao: 33, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2020-1', ano: 2020, semestre: 1, questao: 36, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2020-1', ano: 2020, semestre: 1, questao: 37, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2020-1', ano: 2020, semestre: 1, questao: 40, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2020-1', ano: 2020, semestre: 1, questao: 43, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2020-1', ano: 2020, semestre: 1, questao: 44, letra: 'C', fonte: 'pdf_etec_local' },

  // ETEC 2022 · 2º Semestre (8 Onda 4D)
  { provaCodigo: '2022-2', ano: 2022, semestre: 2, questao: 1, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2022-2', ano: 2022, semestre: 2, questao: 4, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2022-2', ano: 2022, semestre: 2, questao: 10, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2022-2', ano: 2022, semestre: 2, questao: 11, letra: 'A', fonte: 'pdf_etec_local' },
  { provaCodigo: '2022-2', ano: 2022, semestre: 2, questao: 30, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2022-2', ano: 2022, semestre: 2, questao: 31, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2022-2', ano: 2022, semestre: 2, questao: 36, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2022-2', ano: 2022, semestre: 2, questao: 44, letra: 'A', fonte: 'pdf_etec_local' },

  // ETEC 2023 · 2º Semestre (9 Onda 4D)
  { provaCodigo: '2023-2', ano: 2023, semestre: 2, questao: 8, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2023-2', ano: 2023, semestre: 2, questao: 17, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2023-2', ano: 2023, semestre: 2, questao: 22, letra: 'E', fonte: 'pdf_etec_local' },
  { provaCodigo: '2023-2', ano: 2023, semestre: 2, questao: 23, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2023-2', ano: 2023, semestre: 2, questao: 32, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2023-2', ano: 2023, semestre: 2, questao: 38, letra: 'D', fonte: 'pdf_etec_local' },
  { provaCodigo: '2023-2', ano: 2023, semestre: 2, questao: 39, letra: 'C', fonte: 'pdf_etec_local' },
  { provaCodigo: '2023-2', ano: 2023, semestre: 2, questao: 43, letra: 'B', fonte: 'pdf_etec_local' },
  { provaCodigo: '2023-2', ano: 2023, semestre: 2, questao: 45, letra: 'A', fonte: 'pdf_etec_local' },
]

const INDICE_GABARITO_ETEC = new Map<string, LetraOuAnulada>(
  GABARITOS_MATEMATICA_ETEC.map((g) => [`${g.provaCodigo}:${g.questao}`, g.letra]),
)

export function letraDoGabaritoEtec(provaCodigo: string, questao: number): LetraOuAnulada | null {
  return INDICE_GABARITO_ETEC.get(`${provaCodigo}:${questao}`) ?? null
}
