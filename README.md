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
- Laborde, S. et al. (2022). Effects of voluntary slow breathing on heart rate and heart rate variability: a systematic review and a meta-analysis. *Neuroscience & Biobehavioral Reviews*, 138, 104711. https://doi.org/10.1016/j.neubiorev.2022.104711
- Balban, M. Y. et al. (2023). Brief structured respiration practices enhance mood and reduce physiological arousal. *Cell Reports Medicine*, 4(1), 100895. https://doi.org/10.1016/j.xcrm.2022.100895

### Kapalabhati (respiração yogue de alta frequência)

- Telles, S., Raghuraj, P., Arankalle, D., & Naveen, K. V. (2008). Immediate effect of high-frequency yoga breathing on attention. *Indian Journal of Medical Sciences*, 62(1), 20–22. https://doi.org/10.4103/0019-5359.38919
- Telles, S., Singh, N., & Balkrishna, A. (2011). Heart rate variability changes during high frequency yoga breathing and breath awareness. *BioPsychoSocial Medicine*, 5, 4. https://doi.org/10.1186/1751-0759-5-4
- Telles, S., Singh, N., & Balkrishna, A. (2012). Finger dexterity and visual discrimination following two yoga breathing practices. *International Journal of Yoga*, 5(1), 37–41. https://doi.org/10.4103/0973-6131.91710
- Pradhan, B. (2013). Effect of kapalabhati on performance of six-letter cancellation and digit letter substitution task in adults. *International Journal of Yoga*, 6(2), 128–130. https://doi.org/10.4103/0973-6131.113415
- Telles, S., Singh, N., & Balkrishna, A. (2015). Metabolic and ventilatory changes during and after high-frequency yoga breathing. *Medical Science Monitor Basic Research*, 21, 161–171. https://doi.org/10.12659/MSMBR.894945
- Bellissimo, G. F. et al. (2020). The effects of fast and slow yoga breathing on cerebral and central hemodynamics. *International Journal of Yoga*, 13(3), 207–212. https://doi.org/10.4103/ijoy.ijoy_98_19
- Malhotra, V. et al. (2022). Study of immediate neurological and autonomic changes during kapalbhati pranayama in yoga practitioners. *Journal of Family Medicine and Primary Care*, 11(2), 720–727. https://doi.org/10.4103/jfmpc.jfmpc_1662_21
- Budhi, R. B. et al. (2024). Influence of high-frequency yoga breathing (Kapalabhati) on states changes in gamma oscillation. *International Journal of Yoga*. https://doi.org/10.4103/ijoy.ijoy_5_24

### Bhastrika (respiração de fole)

- Pramanik, T. et al. (2009). Immediate effect of slow pace Bhastrika pranayama on blood pressure and heart rate. *Journal of Alternative and Complementary Medicine*, 15(3), 293–295. https://doi.org/10.1089/acm.2008.0440
- Mondal, J., Balakrishnan, R., & Krishnamurthy, M. N. (2015). Regulation of autonomic functions following two high frequency yogic breathing techniques (kapalabhati e bhastrika). *CELLMED*. https://doi.org/10.5667/tang.2014.0015
- Nivethitha, L., Mooventhan, A., & Manjunath, N. K. (2016). Effects of various prāṇāyāma on cardiovascular and autonomic variables. *Ancient Science of Life*, 36(2), 72–77. https://doi.org/10.4103/asl.asl_178_16
- Nivethitha, L. et al. (2021). Evaluation of cardiovascular functions during the practice of different types of yogic breathing techniques. *International Journal of Yoga*, 14(2), 158–162. https://doi.org/10.4103/ijoy.ijoy_61_20

### 4-7-8

- Vierra, J., Boonla, O., & Prasertsri, P. (2022). Effects of sleep deprivation and 4-7-8 breathing control on heart rate variability, blood pressure, blood glucose, and endothelial function in healthy young adults. *Physiological Reports*, 10(13), e15389. https://doi.org/10.14814/phy2.15389

Todas as referências acima foram conferidas no Crossref (DOI e título). Volume e páginas devem ser confirmados no artigo antes de uso em material impresso.

### Técnica

- MDN: agendamento preciso com Web Audio. https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Advanced_techniques

## Licença

O código está sob a [licença MIT](LICENSE): qualquer pessoa pode usar, copiar, modificar e redistribuir, desde que mantenha o aviso de copyright e a licença. O nome AGDHO e sua identidade visual (cores, tipografia e marca) não fazem parte da licença.
