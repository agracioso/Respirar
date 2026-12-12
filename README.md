# Respirar

Marcador de ritmo respiratório para aulas e prática individual. Cada fase do ciclo (inspirar, reter, expirar, suster) pode ser ajustada com **precisão de 0,1 segundo**, de 0,0 a 60,0 s.

Visual no Design System AGDHO v2.

## Por que décimos de segundo

**Kapalabhati.** O caso que motivou o projeto: expiração ativa de 0,1 s e inspiração passiva de 0,2 s, ou seja, um golpe a cada 0,3 s (200 por minuto). Com durações apenas em segundos inteiros, esse ritmo é impossível de programar.

**Respiração lenta.** Com durações apenas em segundos inteiros, as frequências possíveis ficam presas a poucos valores. A respiração ressonante usada em biofeedback de variabilidade da frequência cardíaca, por exemplo, fica perto de 5,5 a 6 respirações por minuto e varia de pessoa para pessoa (Lehrer & Gevirtz, 2014). Com décimos é possível programar, por exemplo:

| Ritmo | Inspira · Expira | Respirações/min |
|---|---|---|
| Coerência 5,5 · 5,5 | 5,5 s · 5,5 s | 5,45 |
| Ressonante 6 rpm | 4,5 s · 5,5 s | 6,00 |
| 5,4 · 5,4 | 5,4 s · 5,4 s | 5,56 |

## Funcionalidades

- **Anel dividido nas fases ativas**, cada arco proporcional à duração da fase, com um marcador que percorre o anel; fases com 0,0 s somem do anel.
- **Kapalabhati e Bhastrika**: opção de marcar com clique também a inspiração (no Bhastrika ela é ativa); opção de começar o ciclo pela expiração; sessão **em rodadas** (golpes por rodada, recuperação, número de rodadas); contagem de golpes no lugar da contagem regressiva; clique curto de 25 ms em cada golpe.
- Quatro fases com ajuste por digitação (`5,5` ou `5.5`), por botões de ±0,1 s e ±1 s ou pelas setas do teclado (Shift = ±1 s).
- Predefinições: Kapalabhati 0,1 · 0,2 (200 golpes/min); Kapalabhati iniciante 0,2 · 0,8 (60/min); Bhastrika 0,3 · 0,3 (100 respirações/min); Bhastrika iniciante 0,6 · 0,6 (50/min); coerência 5,5 · 5,5; quadrada 4 · 4 · 4 · 4; 4 · 7 · 8; expiração alongada 4 · 6; ressonante 6 rpm.
- Ritmos personalizados salvos no navegador.
- Duração da sessão em minutos, com contagem inicial.
- Sons distintos por fase, tique opcional a cada segundo e vibração no celular.
- Modo tela cheia para projeção em sala.
- Link compartilhável com o ritmo, valores em décimos de segundo. Ex.: `#i=55&hi=0&e=55&ho=0&m=5` (coerência, 5 min) ou `#i=2&hi=0&e=1&ho=0&x=1&g=30&r=300&n=3` (Kapalabhati, 3 rodadas de 30 golpes com 30 s de recuperação).
- A tela não apaga durante a sessão, nos navegadores que oferecem esse recurso.

## Como a precisão é garantida

- As durações são guardadas como **números inteiros de décimos de segundo**, o que evita erros de arredondamento de ponto flutuante.
- O estado de cada instante é calculado a partir do tempo total decorrido (`performance.now()`), e não somando incrementos quadro a quadro. Assim, o ritmo não acumula atraso mesmo após centenas de ciclos (há um teste que verifica o alinhamento no ciclo 1000).
- Os sons são agendados com antecedência no relógio do Web Audio, que tem resolução de milissegundos e não depende do ritmo de atualização da tela.
- A tela atualiza a cerca de 60 quadros por segundo (≈16 ms): uma fase de 0,1 s aparece em cerca de 6 quadros.
- Nenhum som é mais longo que 60% da sua fase, então o clique de uma expiração de 0,1 s não invade a inspiração.
- Em ritmos com ciclo menor que 2 s, o disco central não troca de cor nem de tamanho a cada fase: área grande piscando mais de 3 vezes por segundo pode provocar crises em pessoas fotossensíveis (WCAG 2.3.1). O anel e o marcador continuam mostrando cada fase.

Medição no Chromium, numa sessão Kapalabhati de 2 rodadas de 10 golpes: os 20 cliques foram agendados no relógio de áudio com intervalo de 300,0 ms entre golpes, e 2 300 ms na passagem pela recuperação de 2 s.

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

Prática de bem-estar, não tratamento médico. Kapalabhati e Bhastrika são tradicionalmente contraindicados na gravidez, na hipertensão, em doenças cardíacas, na epilepsia, em hérnias e após cirurgia abdominal recente. Interrompa se sentir tontura, falta de ar ou desconforto. Retenções longas não devem ser praticadas na água, dirigindo, na gravidez ou com problemas cardíacos sem orientação profissional.

## Referências

- Lehrer, P. M., & Gevirtz, R. (2014). Heart rate variability biofeedback: how and why does it work? *Frontiers in Psychology*, 5, 756. https://doi.org/10.3389/fpsyg.2014.00756
- Zaccaro, A. et al. (2018). How breath-control can change your life: a systematic review on psycho-physiological correlates of slow breathing. *Frontiers in Human Neuroscience*, 12, 353. https://doi.org/10.3389/fnhum.2018.00353
- MDN: agendamento preciso com Web Audio. https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Advanced_techniques

## Licença

O código está sob a [licença MIT](LICENSE): qualquer pessoa pode usar, copiar, modificar e redistribuir, desde que mantenha o aviso de copyright e a licença. O nome AGDHO e sua identidade visual (cores, tipografia e marca) não fazem parte da licença.
