# Análise Comparativa de Precisão: HC-SR04 vs. Sharp GP2Y0A21YK0F

Aplicação web de suporte visual e bancada experimental para o artigo científico:
> **"Análise Comparativa de Precisão: Sensor Ultrassônico (HC-SR04) vs. Sensor Óptico/Infravermelho (Sharp GP2Y0A21YK0F) sob Perturbações Ambientais"**

## Como Executar Localmente
1. Abra o arquivo `index.html` diretamente no **Google Chrome** ou **Microsoft Edge** (versão Desktop).
2. **Conexão com o Arduino Uno físico (Web Serial API):**
   - Grave o sketch `firmware_arduino_uno.ino` no Arduino Uno (também disponível pelo botão **"Código Arduino"** no cabeçalho da aplicação).
   - Feche o *Serial Monitor* da IDE Arduino para liberar a porta COM.
   - Clique em **"Conectar Arduino (USB)"**, selecione a porta serial e acompanhe as leituras reais em tempo real a **115200 bps**.
   - Caso a porta serial não esteja conectada ou não haja dados chegando, o sistema permanece no status **"Desconectado / Aguardando dados seriais"**.

## Estrutura do Projeto
- `index.html` — Estrutura semântica HTML5, SVGs automotivos em escala proporcional (80 cm → 10 cm), carrossel de ambientes e tabelas acessíveis.
- `styles.css` — Tema Light Mode de alto contraste otimizado para projetor, alertas críticos piscantes e responsividade via `@container`.
- `app.js` — Protocolo Web Serial API (115200 bps), parser resiliente de stream CSV, animação a 60 FPS, captura amostral ($N = 30$), estatística descritiva automática e exportação CSV padrão Excel Brasil (`;` e vírgula decimal com BOM UTF-8).
- `firmware_arduino_uno.ino` — Código C++ de referência para Arduino Uno transmitindo `distancia_ultrassonico,distancia_infravermelho`.
