# O Infinito na Palma da Mão: O Segredo das Dízimas Periódicas

> Disciplina: Matemática · Público: 9°ano ao Ensino Médio · URL: https://heisslab.com.br/repositorio/dizima · PDF: https://heisslab.com.br/pdfs/dizima-00.pdf
>
> Você já parou para pensar por que algumas frações representam números decimais infinitos, que não acabam nunca?  Qual é a função desse tipo de número na matemática e no universo?

## O Infinito na Palma da Mão: O Segredo das Dízimas Periódicas

Você já parou para pensar por que $\frac{1}{4} = 0{,}25$ termina limpinho, enquanto $\frac{1}{3} = 0{,}333\dots$ e $\frac{1}{7} = 0{,}142857142857\dots$ nunca chegam ao fim? Não é defeito da matemática — é consequência direta da **engrenagem da base 10**!

### Por Que Algumas Frações Viram Infinitas? (O Filtro dos Primos $2$ e $5$)

A nossa base decimal é construída a partir do número $10 = 2 \times 5$. Portanto:
* Se o denominador de uma fração simplificada só tiver fatores primos **$2$** e/ou **$5$** (como $4 = 2^2$, $8 = 2^3$, $20 = 2^2 \times 5$), a divisão sempre zera o resto e gera um **decimal exato**.
* Se aparecer **qualquer outro fator primo** no denominador ($3, 7, 11, 13\dots$), nenhuma potência de $10$ será divisível por ele. O algoritmo da divisão entra em ciclo de restos repetidos — nasce a **dízima periódica**!

Nosso cérebro vive num mundo físico finito e costuma enxergar a dízima como um filme que desenrola no tempo (**infinito potencial**), mas a matemática nos permite segurar essa sequência inteira na palma da mão como um objeto acabado (**infinito atual**): a **fração geratriz**.

### A Mecânica de Engarrafar o Infinito (Usando a Balança, Sem "Passa Dividindo")

Imagine a dízima periódica simples:

$$x = 0{,}111111\dots$$

Multiplicando os **dois pratos da balança** por $10$, deslocamos a vírgula exatamente uma casa para a direita — puxando um ciclo do período para a parte inteira sem alterar a cauda infinita:

$$10x = 1{,}111111\dots$$

Agora subtraímos a primeira igualdade da segunda. As caudas infinitas se alinham e se anulam com precisão cirúrgica:

$$10x - x = 1{,}111111\dots - 0{,}111111\dots \implies 9x = 1$$

Dividindo os **dois lados por $9$** para manter a balança reta, descobrimos a fração geratriz exata:

$$x = \frac{1}{9}$$

E se o período tiver **dois algarismos** repetindo, como $x = 0{,}121212\dots$? Multiplicamos os dois pratos por $100$ ($10^2$) para deslocar o bloco completo:

$$100x = 12{,}121212\dots \implies 100x - x = 12 \implies 99x = 12 \implies x = \frac{12}{99} = \frac{4}{33}$$

> **Por que $0{,}999\dots = 1$ (e não "quase $1$")?**
> 1. **Pela álgebra:** $x = 0{,}999\dots \implies 10x = 9{,}999\dots \implies 9x = 9 \implies x = 1$.
> 2. **Pelas frações:** sabemos que $\frac{1}{3} = 0{,}333\dots$. Multiplicando os dois lados por $3$, temos $\frac{3}{3} = 0{,}999\dots$, logo $1 = 0{,}999\dots$.
> 3. **Pela densidade dos números reais:** se dois números fossem diferentes, existiria sempre um número no meio deles (a média). Tente encontrar um número real entre $0{,}999\dots$ e $1$ — não cabe nem um grão de poeira!

### Duas Curiosidades Que Fazem a Mente Acordar

* **A Roda Mágica do $7$ (Número Cíclico $142857$):** $\frac{1}{7} = 0{,}\overline{142857}$. Multiplique $142857$ por $2, 3, 4, 5$ e $6$: você obtém **$285714$**, **$428571$**, **$571428$**, **$714285$** e **$857142$** — exatamente os mesmos seis dígitos girando em círculo sem mudar de ordem! E por $7$? Dá **$999999$**!
* **Quando um Arredondamento Vira Catástrofe Real:** Em computadores (padrão binário **IEEE 754**), o inocente número $0{,}1$ vira uma **dízima periódica binária infinita**! Em 1991, um truncamento minúsculo de $0{,}1$ segundo no relógio de um sistema de defesa **Patriot** acumulou erro ao longo de 100 horas e causou falha real de interceptação. Entender frações exatas versus aproximações truncadas não é detalhe de prova — é engenharia de precisão.

Agora é a sua vez de engarrafar seus próprios infinitos!

### PARTE 1: O Domador de Noves (Repetição de 1 algarismo)

A regra nasce direto do equilíbrio acima: coloque o algarismo que se repete no numerador e um único $9$ no denominador.

* $0,222\dots = \frac{\quad}{\quad}$

* $0,444\dots = \frac{\quad}{\quad}$

* $0,555\dots = \frac{\quad}{\quad}$

* $0,777\dots = \frac{\quad}{\quad}$

* $0,888\dots = \frac{\quad}{\quad}$

* $0,111\dots = \frac{\quad}{\quad}$

* $0,333\dots = \frac{\quad}{\quad}$ (Dica de Ouro: Tente simplificar dividindo em cima e embaixo por 3!)

* $0,666\dots = \frac{\quad}{\quad}$ (Dica de Ouro: Simplifique por 3 também!)

* $0,999\dots = \frac{\quad}{\quad}$ (Desafio: escreva a fração e prove por que ela é exatamente igual a $1$!)

* $1,222\dots = \frac{\quad}{\quad}$ (Dica: Pense que é o número 1 inteiro + a fração do $0,222\dots$)


### PARTE 2: O Desafio dos Noventa e Nove (Repetição de 2 algarismos)

Se dois algarismos formam o padrão infinito, o nosso escudo será o número $99$ ($10^2 - 1$).

* $0,151515\dots = \frac{\quad}{\quad}$
* $0,232323\dots = \frac{\quad}{\quad}$
* $0,454545\dots = \frac{\quad}{\quad}$
* $0,727272\dots = \frac{\quad}{\quad}$
* $0,818181\dots = \frac{\quad}{\quad}$
* $0,949494\dots = \frac{\quad}{\quad}$
* $0,101010\dots = \frac{\quad}{\quad}$
* $0,505050\dots = \frac{\quad}{\quad}$
* $0,121212\dots = \frac{\quad}{\quad}$
* $2,151515\dots = \frac{\quad}{\quad}$ (Lembre-se: são 2 inteiros acompanhados da fração do 15)

### PARTE 3: O Gigante do 999 (Repetição de 3 algarismos)

Mesmo quando o período cresce para três algarismos, a mecânica de deslocar por $10^3 = 1000$ não falha nunca: 3 algarismos repetindo geram $999$ no denominador!

* $0,123123\dots = \frac{\quad}{\quad}$
* $0,456456\dots = \frac{\quad}{\quad}$
* $0,789789\dots = \frac{\quad}{\quad}$
* $0,105105\dots = \frac{\quad}{\quad}$
* $0,998998\dots = \frac{\quad}{\quad}$
* $0,005005\dots = \frac{\quad}{\quad}$
* $0,314314\dots = \frac{\quad}{\quad}$
* $0,700700\dots = \frac{\quad}{\quad}$
* $0,250250\dots = \frac{\quad}{\quad}$
* $5,123123\dots = \frac{\quad}{\quad}$ (5 inteiros mais a fração do 123)

### PARTE 4: A Viagem de Volta (Da Fração para o Infinito)

Agora eu te dou a fração equilibrada. O seu trabalho é soltar o infinito! Escreva qual é o número decimal que ela gera (não esqueça das reticências "..." no final).
* $\frac{5}{9} =$ _______________
* $\frac{8}{9} =$ _______________
* $\frac{25}{99} =$ _______________
* $\frac{89}{99} =$ _______________
* $\frac{14}{99} =$ _______________
* $\frac{7}{9} =$ _______________
* $\frac{321}{999} =$ _______________
* $\frac{505}{999} =$ _______________
* $\frac{42}{99} =$ _______________

O Grande Salto: $\frac{1}{3} =$ _______________ (Dica final: Multiplique numerador e denominador por 3 para fazer o 9 aparecer na base, e só então solte o infinito!)
