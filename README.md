# Respirar

Marcador de ritmo respiratório para aulas e prática individual. Cada fase do ciclo (inspirar, segurar cheio, expirar, segurar vazio) pode ser ajustada com **precisão de 0,1 segundo**, de 0,0 a 60,0 s.

Visual no Design System AGDHO v2.

## Por que décimos de segundo

Com durações apenas em segundos inteiros, as frequências possíveis ficam presas a poucos valores. A respiração ressonante usada em biofeedback de variabilidade da frequência cardíaca, por exemplo, fica perto de 5,5 a 6 respirações por minuto e varia de pessoa para pessoa (Lehrer & Gevirtz, 2014). Com décimos é possível programar, por exemplo:

| Ritmo | Inspira · Expira | Respirações/min |
|---|---|---|
| Coerência 5,5 · 5,5 | 5,5 s · 5,5 s | 5,45 |
| Ressonante 6 rpm | 4,5 s · 5,5 s | 6,00 |
| 5,4 · 5,4 | 5,4 s · 5,4 s | 5,56 |

## Funcionalidades

- Quatro fases com ajuste por digitação (`5,5` ou `5.5`), por botões de ±0,1 s e ±1 s ou pelas setas do teclado (Shift = ±1 s).
- Predefinições: coerência 5,5 · 5,5; quadrada 4 · 4 · 4 · 4; 4 · 7 · 8; expiração alongada 4 · 6; ressonante 6 rpm.
- Ritmos personalizados salvos no navegador.
- Duração da sessão em minutos, com contagem inicial.
- Sons distintos por fase, tique opcional a cada segundo e vibração no celular.
- Modo tela cheia para projeção em sala.
- Link compartilhável com o ritmo (ex.: `#i=55&hi=0&e=55&ho=0&m=5`, valores em décimos de segundo).
- A tela não apaga durante a sessão, nos navegadores que oferecem esse recurso.

## Como a precisão é garantida

- As durações são guardadas como **números inteiros de décimos de segundo**, o que evita erros de arredondamento de ponto flutuante.
- O estado de cada instante é calculado a partir do tempo total decorrido (`performance.now()`), e não somando incrementos quadro a quadro. Assim, o ritmo não acumula atraso mesmo após centenas de ciclos (há um teste que verifica o alinhamento no ciclo 1000).
- Os sons são agendados com antecedência no relógio do Web Audio, que tem resolução de milissegundos e não depende do ritmo de atualização da tela.
- A tela atualiza a cerca de 60 quadros por segundo (≈16 ms), bem abaixo do décimo de segundo exibido.

## Usar

Não há etapa de compilação. Sirva a pasta com qualquer servidor estático:

```bash
npm start          # python3 -m http.server 8000
# abra http://localhost:8000
```

Os módulos JavaScript não funcionam se o arquivo for aberto direto pelo sistema de arquivos (`file://`), por isso é necessário um servidor.

## Testes

```bash
npm test
```

## Aviso

Prática de bem-estar, não tratamento médico. Interrompa se sentir tontura, falta de ar ou desconforto. Retenções longas não devem ser praticadas na água, dirigindo, na gravidez ou com problemas cardíacos sem orientação profissional.

## Referências

- Lehrer, P. M., & Gevirtz, R. (2014). Heart rate variability biofeedback: how and why does it work? *Frontiers in Psychology*, 5, 756. https://doi.org/10.3389/fpsyg.2014.00756
- Zaccaro, A. et al. (2018). How breath-control can change your life: a systematic review on psycho-physiological correlates of slow breathing. *Frontiers in Human Neuroscience*, 12, 353. https://doi.org/10.3389/fnhum.2018.00353
- MDN: agendamento preciso com Web Audio. https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Advanced_techniques
