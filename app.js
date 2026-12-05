/**
 * ============================================================================
 * SISTEMA WEB DE INSTRUMENTAÇÃO ELETRÔNICA — LÓGICA PRINCIPAL (ES6+)
 * Artigo: "Análise Comparativa de Precisão: Sensor Ultrassônico (HC-SR04) vs.
 *          Sensor Óptico/Infravermelho (Sharp GP2Y0A21YK0F) sob Perturbações Ambientais"
 * ============================================================================
 */

(() => {
  'use strict';

  /* --------------------------------------------------------------------------
   * 1. CONSTANTES CIENTÍFICAS E METADADOS DOS CENÁRIOS (TABELA 1 DO ARTIGO)
   * -------------------------------------------------------------------------- */
  const BAUD_RATE = 115200;
  const SAMPLE_TARGET_N = 30;
  const STORAGE_KEY = 'sbc_sensor_precision_records_v1';
  const TELEMETRY_MAX_POINTS = 60;
  const DISTANCES_VREAL = [10, 20, 30, 40, 50, 60, 70, 80];

  const SCENARIOS = {
    c1: {
      id: 'c1',
      code: 'Cenário 1',
      shortTitle: 'Controle Base',
      fullLabel: 'Cenário 1: Controle Base (Luz ambiente difusa + Alvo branco mate)',
      darkTarget: false,
      solarGlare: false
    },
    c2: {
      id: 'c2',
      code: 'Cenário 2',
      shortTitle: 'Perturbação Óptica',
      fullLabel: 'Cenário 2: Perturbação Óptica (Incidência solar direta + Alvo branco mate)',
      darkTarget: false,
      solarGlare: true
    },
    c3: {
      id: 'c3',
      code: 'Cenário 3',
      shortTitle: 'Perturbação de Albedo',
      fullLabel: 'Cenário 3: Perturbação de Albedo (Luz ambiente difusa + Alvo preto fosco)',
      darkTarget: true,
      solarGlare: false
    },
    c4: {
      id: 'c4',
      code: 'Cenário 4',
      shortTitle: 'Condição Extrema',
      fullLabel: 'Cenário 4: Condição Extrema (Incidência solar direta + Alvo preto fosco)',
      darkTarget: true,
      solarGlare: true
    }
  };

  /* --------------------------------------------------------------------------
   * 2. ESTADO GLOBAL REATIVO DA APLICAÇÃO
   * -------------------------------------------------------------------------- */
  const state = {
    // Conexão Serial (Web Serial API 115200 bps)
    serialConnected: false,
    serialPort: null,
    serialReader: null,
    keepReadingSerial: false,
    lineBuffer: '',
    receivingSerialData: false,
    lastPacketTimestamp: 0,

    // Últimas leituras válidas
    latestUs: null,
    latestIr: null,
    uiDirty: false,
    wavePhase: 0,

    // Métricas de fluxo serial e debug
    validPackets: 0,
    ignoredPackets: 0,
    packetsInLastSecond: 0,
    currentHz: 0,
    logPaused: false,
    logLines: [],
    lastRawLine: '',

    // Histórico curto para o gráfico em tempo real
    telemetryLabels: [],
    telemetryUs: [],
    telemetryIr: [],

    // Captura Amostral (N = 30 leituras)
    capturing: false,
    captureScenarioId: 'c1',
    captureVReal: 10,
    captureBufferUs: [],
    captureBufferIr: [],

    // Registros consolidados da Bancada Experimental (Tabelas 3 e 4)
    records: []
  };

  /* --------------------------------------------------------------------------
   * 3. REFERÊNCIAS DE ELEMENTOS DO DOM
   * -------------------------------------------------------------------------- */
  const dom = {
    // Cabeçalho e Conexão
    serialStatusBadge: document.getElementById('serial-status-badge'),
    serialStatusText: document.getElementById('serial-status-text'),
    serialRateBadge: document.getElementById('serial-rate-badge'),
    btnConnectSerial: document.getElementById('btn-connect-serial'),
    connectBtnLabel: document.getElementById('connect-btn-label'),
    browserWarning: document.getElementById('browser-serial-warning'),

    // Modal Firmware Arduino
    btnOpenFirmware: document.getElementById('btn-open-firmware'),
    firmwareDialog: document.getElementById('firmware-dialog'),
    btnCloseFirmware: document.getElementById('btn-close-firmware'),
    btnCopyFirmware: document.getElementById('btn-copy-firmware'),
    firmwareCodeBlock: document.getElementById('firmware-code-block'),

    // Carrossel
    carouselTrack: document.getElementById('carousel-track'),
    carouselMarkers: document.getElementById('carousel-markers'),
    btnCarouselPrev: document.getElementById('btn-carousel-prev'),
    btnCarouselNext: document.getElementById('btn-carousel-next'),
    carouselLiveRegion: document.getElementById('carousel-live-region'),

    // Ambiente 1: Sensor de Estacionamento
    parkingDeltaValue: document.getElementById('parking-delta-value'),

    panelUltrasonic: document.getElementById('panel-ultrasonic'),
    usProximityBadge: document.getElementById('us-proximity-badge'),
    usGiantValue: document.getElementById('us-giant-value'),
    usBarsMeter: document.getElementById('us-bars-meter'),
    usCarGroup: document.getElementById('us-car-group'),
    usWavesGroup: document.getElementById('us-waves-group'),
    usDimLine: document.getElementById('us-dim-line'),

    panelInfrared: document.getElementById('panel-infrared'),
    irProximityBadge: document.getElementById('ir-proximity-badge'),
    irGiantValue: document.getElementById('ir-giant-value'),
    irBarsMeter: document.getElementById('ir-bars-meter'),
    irCarGroup: document.getElementById('ir-car-group'),
    irBeamsGroup: document.getElementById('ir-beams-group'),
    irDimLine: document.getElementById('ir-dim-line'),
    irWallSurface: document.getElementById('ir-wall-surface'),
    irWallFrontEdge: document.getElementById('ir-wall-front-edge'),

    // Ambiente 2: Bancada Experimental SBC
    wbLiveUs: document.getElementById('wb-live-us'),
    wbLiveIr: document.getElementById('wb-live-ir'),
    expScenarioSelect: document.getElementById('exp-scenario-select'),
    expVRealSelect: document.getElementById('exp-vreal-select'),
    btnCaptureSample: document.getElementById('btn-capture-sample'),
    captureBtnLabel: document.getElementById('capture-btn-label'),
    chkAutoAdvance: document.getElementById('chk-auto-advance'),
    vrealChipBtns: Array.from(document.querySelectorAll('.chip-btn[data-vreal]')),

    captureProgressStatus: document.getElementById('capture-progress-status'),
    captureProgressCount: document.getElementById('capture-progress-count'),
    captureProgressBar: document.getElementById('capture-progress-bar'),

    latestCaptureMeta: document.getElementById('latest-capture-meta'),
    latestUsSummary: document.getElementById('latest-us-summary'),
    latestIrSummary: document.getElementById('latest-ir-summary'),

    linearityChartSubtitle: document.getElementById('linearity-chart-subtitle'),
    errorChartSubtitle: document.getElementById('error-chart-subtitle'),

    recordsCountBadge: document.getElementById('records-count-badge'),
    tableFilterScenario: document.getElementById('table-filter-scenario'),
    btnClearTable: document.getElementById('btn-clear-table'),
    btnExportCsv: document.getElementById('btn-export-csv'),
    resultsTableBody: document.getElementById('results-table-body'),

    // Rodapé Serial Debug
    serialLastLine: document.getElementById('serial-last-line'),
    serialCounters: document.getElementById('serial-counters'),
    btnToggleLogDrawer: document.getElementById('btn-toggle-log-drawer'),
    serialLogDrawer: document.getElementById('serial-log-drawer'),
    btnPauseLog: document.getElementById('btn-pause-log'),
    btnClearLog: document.getElementById('btn-clear-log'),
    serialLogPre: document.getElementById('serial-log-pre')
  };

  // Instâncias Chart.js
  let liveChart = null;
  let linearityChart = null;
  let errorPctChart = null;

  /* --------------------------------------------------------------------------
   * 4. FUNÇÕES UTILITÁRIAS E FORMATAÇÃO NUMÉRICA (PADRÃO BRASIL)
   * -------------------------------------------------------------------------- */
  function formatNumberPtBr(value, decimals = 2) {
    if (!Number.isFinite(value)) return '--,-';
    return value.toFixed(decimals).replace('.', ',');
  }

  function clamp(val, min, max) {
    return Math.min(Math.max(val, min), max);
  }

  /* --------------------------------------------------------------------------
   * 5. NAVEGAÇÃO EM CARROSSEL ACESSÍVEL COM SCROLL SNAP
   * -------------------------------------------------------------------------- */
  function initCarousel() {
    const track = dom.carouselTrack;
    const slides = Array.from(track.children);
    const markersNav = dom.carouselMarkers;
    const btnPrev = dom.btnCarouselPrev;
    const btnNext = dom.btnCarouselNext;

    let settledIndex = 0;
    let activeMarkerIndex = -1;
    let pendingTargetIndex = null;
    let pendingScrollStartLeft = null;
    let rafId = null;
    let scrollDebounceTimer = null;

    // Construção dinâmica dos botões marcadores no cabeçalho
    const markerButtons = slides.map((slide, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = slide.dataset.markerName || `Ambiente ${idx + 1}`;
      btn.addEventListener('click', () => scrollToSlide(idx));
      markersNav.appendChild(btn);
      return btn;
    });

    function getNearestSlideIndex() {
      const trackCenter = track.scrollLeft + track.clientWidth / 2;
      let bestIdx = 0;
      let bestDist = Infinity;
      slides.forEach((slide, idx) => {
        const slideCenter = slide.offsetLeft + slide.offsetWidth / 2;
        const dist = Math.abs(slideCenter - trackCenter);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      });
      return bestIdx;
    }

    function setActiveMarker(idx) {
      if (idx === activeMarkerIndex) return;
      activeMarkerIndex = idx;
      markerButtons.forEach((btn, i) => {
        if (i === idx) {
          btn.setAttribute('aria-current', 'true');
        } else {
          btn.removeAttribute('aria-current');
        }
      });
    }

    function updateControlsState(idx, announceChange) {
      const prevDisabled = idx <= 0;
      const nextDisabled = idx >= slides.length - 1;

      // Redireciona foco caso o botão focado seja desabilitado (WCAG / Modern Web Guidance)
      if (prevDisabled && document.activeElement === btnPrev) {
        btnNext.focus();
      } else if (nextDisabled && document.activeElement === btnNext) {
        btnPrev.focus();
      }

      btnPrev.disabled = prevDisabled;
      btnNext.disabled = nextDisabled;
      setActiveMarker(idx);

      if (announceChange && idx !== settledIndex) {
        const label = slides[idx].getAttribute('aria-label') || `Ambiente ${idx + 1} de ${slides.length}`;
        dom.carouselLiveRegion.textContent = `Exibindo ${label}`;
      }
      settledIndex = idx;

      // Redimensiona gráficos quando o slide estabiliza
      if (liveChart) liveChart.resize();
      if (linearityChart) linearityChart.resize();
      if (errorPctChart) errorPctChart.resize();
    }

    function scrollToSlide(targetIdx) {
      const clampedIdx = clamp(targetIdx, 0, slides.length - 1);
      const targetSlide = slides[clampedIdx];
      if (!targetSlide) return;

      pendingTargetIndex = clampedIdx;
      pendingScrollStartLeft = track.scrollLeft;
      setActiveMarker(clampedIdx);

      const trackCenter = track.scrollLeft + track.clientWidth / 2;
      const slideCenter = targetSlide.offsetLeft + targetSlide.offsetWidth / 2;
      const deltaLeft = slideCenter - trackCenter;

      track.scrollBy({ left: deltaLeft });
    }

    function onScrollSettled() {
      const currentIdx = getNearestSlideIndex();
      // Ignora settle prematuro na posição de origem antes de iniciar o movimento solicitado
      if (
        pendingTargetIndex !== null &&
        currentIdx !== pendingTargetIndex &&
        Math.abs(track.scrollLeft - pendingScrollStartLeft) < 2
      ) {
        return;
      }
      pendingTargetIndex = null;
      pendingScrollStartLeft = null;
      updateControlsState(currentIdx, true);
    }

    btnPrev.addEventListener('click', () => {
      const baseIdx = pendingTargetIndex !== null ? pendingTargetIndex : getNearestSlideIndex();
      scrollToSlide(baseIdx - 1);
    });

    btnNext.addEventListener('click', () => {
      const baseIdx = pendingTargetIndex !== null ? pendingTargetIndex : getNearestSlideIndex();
      scrollToSlide(baseIdx + 1);
    });

    // Atualiza marcador em tempo real durante rolagem manual (throttled por rAF)
    track.addEventListener('scroll', () => {
      if (pendingTargetIndex === null && rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          setActiveMarker(getNearestSlideIndex());
        });
      }

      if (!('onscrollend' in window)) {
        clearTimeout(scrollDebounceTimer);
        scrollDebounceTimer = setTimeout(onScrollSettled, 140);
      }
    }, { passive: true });

    if ('onscrollend' in window) {
      track.addEventListener('scrollend', onScrollSettled);
    }

    // Atalho opcional Alt + Seta Esquerda/Direita para apresentador com passador de slides
    document.addEventListener('keydown', (e) => {
      if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        scrollToSlide((pendingTargetIndex ?? getNearestSlideIndex()) + 1);
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        scrollToSlide((pendingTargetIndex ?? getNearestSlideIndex()) - 1);
      }
    });

    // Sincronização inicial silenciosa
    updateControlsState(0, false);
  }

  /* --------------------------------------------------------------------------
   * 6. PROTOCOLO WEB SERIAL API (115200 BAUDS) E PARSER CSV RESILIENTE
   * -------------------------------------------------------------------------- */
  function checkWebSerialSupport() {
    if (!('serial' in navigator)) {
      dom.browserWarning.hidden = false;
    } else {
      navigator.serial.addEventListener('disconnect', (event) => {
        if (state.serialPort && event.target === state.serialPort) {
          handleSerialDisconnected('Desconectado / Aguardando dados seriais');
        }
      });
    }
  }

  async function toggleSerialConnection() {
    if (state.serialConnected) {
      await disconnectArduinoSerial();
    } else {
      await connectArduinoSerial();
    }
  }

  async function connectArduinoSerial() {
    if (!('serial' in navigator)) {
      dom.browserWarning.hidden = false;
      alert('Seu navegador não suporta a Web Serial API. Abra este arquivo no Google Chrome ou Microsoft Edge.');
      return;
    }

    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: BAUD_RATE });

      state.serialPort = port;
      state.serialConnected = true;
      state.keepReadingSerial = true;
      state.receivingSerialData = false;
      state.lineBuffer = '';

      updateConnectionUI();
      appendSerialLog(`[SISTEMA] Porta USB aberta em ${BAUD_RATE} bps. Aguardando dados seriais do Arduino Uno...`);

      readSerialStreamLoop();
    } catch (err) {
      if (err && err.name === 'NotFoundError') {
        // Usuário cancelou o seletor de porta COM
        return;
      }
      appendSerialLog(`[ERRO USB] Falha ao abrir porta serial: ${err.message || err}`);
      alert(`Não foi possível abrir a porta serial (${BAUD_RATE} bps).\nVerifique se o Serial Monitor da IDE Arduino está fechado.\n\nDetalhe: ${err.message || err}`);
    }
  }

  async function disconnectArduinoSerial() {
    state.keepReadingSerial = false;
    try {
      if (state.serialReader) {
        await state.serialReader.cancel();
      }
    } catch (_) {
      // Ignora erro de cancelamento
    }
    try {
      if (state.serialPort) {
        await state.serialPort.close();
      }
    } catch (_) {
      // Ignora erro de fechamento
    }
    handleSerialDisconnected('Desconectado / Aguardando dados seriais');
  }

  function handleSerialDisconnected(statusLabel = 'Desconectado / Aguardando dados seriais') {
    state.serialConnected = false;
    state.keepReadingSerial = false;
    state.receivingSerialData = false;
    state.serialReader = null;
    state.serialPort = null;
    state.currentHz = 0;
    state.latestUs = null;
    state.latestIr = null;

    if (state.capturing) {
      cancelSampleCapture('Coleta interrompida devido à desconexão serial.');
    }

    resetSensorVisualsToIdle();
    updateConnectionUI(statusLabel);
    appendSerialLog(`[SISTEMA] ${statusLabel}.`);
  }

  /**
   * Loop assíncrono não-bloqueante que decodifica fragmentos de bytes UTF-8,
   * reconstrói linhas completas terminadas em \n ou \r\n e encaminha ao parser.
   */
  async function readSerialStreamLoop() {
    const decoder = new TextDecoder('utf-8');

    while (state.serialPort && state.serialPort.readable && state.keepReadingSerial) {
      const reader = state.serialPort.readable.getReader();
      state.serialReader = reader;

      try {
        while (state.keepReadingSerial) {
          const { value, done } = await reader.read();
          if (done) break;
          if (!value) continue;

          state.lineBuffer += decoder.decode(value, { stream: true });

          // Proteção contra estouro de memória caso o dispositivo envie bytes sem quebra de linha
          if (state.lineBuffer.length > 4096) {
            state.lineBuffer = state.lineBuffer.slice(-1024);
          }

          const lines = state.lineBuffer.split(/\r?\n/);
          // O último item é um fragmento incompleto (ou string vazia se terminou exatamente em \n)
          state.lineBuffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            processIncomingSerialLine(rawLine, 'Hardware / Serial');
          }
        }
      } catch (err) {
        if (state.keepReadingSerial) {
          appendSerialLog(`[ERRO LEITURA] ${err.message || err}`);
        }
      } finally {
        try {
          reader.releaseLock();
        } catch (_) {
          // Lock já liberado
        }
      }
    }
  }

  /**
   * Parser resiliente de linha CSV: "distancia_ultrassonico,distancia_infravermelho"
   */
  function processIncomingSerialLine(rawLine, sourceLabel = 'Hardware / Serial') {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    const parts = trimmed.split(',');
    if (parts.length < 2) {
      state.ignoredPackets += 1;
      appendSerialLog(`[IGNORADO] Formato inválido: "${trimmed}"`);
      state.uiDirty = true;
      return;
    }

    const distUs = Number(parts[0].trim());
    const distIr = Number(parts[1].trim());

    // Valida números finitos dentro de limites físicos plausíveis (0,5 cm a 500 cm)
    if (
      !Number.isFinite(distUs) ||
      !Number.isFinite(distIr) ||
      distUs <= 0 ||
      distUs > 500 ||
      distIr <= 0 ||
      distIr > 500
    ) {
      state.ignoredPackets += 1;
      appendSerialLog(`[IGNORADO] Valores fora de faixa: "${trimmed}"`);
      state.uiDirty = true;
      return;
    }

    ingestValidatedReading(distUs, distIr, trimmed, sourceLabel);
  }

  /**
   * Atualiza o estado em memória imediatamente (garantindo fidelidade de N=30 amostras)
   * e sinaliza uiDirty para atualização gráfica desacoplada a 60 FPS.
   */
  function ingestValidatedReading(distUs, distIr, rawText, sourceLabel = 'Hardware / Serial') {
    const wasWaitingData = !state.receivingSerialData;
    state.receivingSerialData = true;
    state.lastPacketTimestamp = Date.now();
    state.latestUs = distUs;
    state.latestIr = distIr;
    state.validPackets += 1;
    state.packetsInLastSecond += 1;
    state.lastRawLine = rawText;

    if (wasWaitingData) {
      updateConnectionUI();
    }

    appendSerialLog(`RX [${sourceLabel}]: ${rawText}`);

    // Alimenta buffer circular do gráfico de série temporal
    const nowLabel = new Date().toLocaleTimeString('pt-BR', {
      minute: '2-digit',
      second: '2-digit'
    });
    state.telemetryLabels.push(nowLabel);
    state.telemetryUs.push(distUs);
    state.telemetryIr.push(distIr);

    if (state.telemetryLabels.length > TELEMETRY_MAX_POINTS) {
      state.telemetryLabels.shift();
      state.telemetryUs.shift();
      state.telemetryIr.shift();
    }

    // Se houver captura experimental N=30 em andamento, registra amostra exata
    if (state.capturing) {
      state.captureBufferUs.push(distUs);
      state.captureBufferIr.push(distIr);

      const collected = state.captureBufferUs.length;
      updateCaptureProgressUI(collected);

      if (collected >= SAMPLE_TARGET_N) {
        finalizeSampleCapture(sourceLabel);
      }
    }

    state.uiDirty = true;
  }

  function appendSerialLog(line) {
    if (state.logPaused) return;
    state.logLines.push(line);
    if (state.logLines.length > 40) {
      state.logLines.shift();
    }
  }

  function updateConnectionUI(customDisconnectedText) {
    dom.serialStatusBadge.classList.remove(
      'status-pill--disconnected',
      'status-pill--connected'
    );

    if (state.serialConnected && state.receivingSerialData) {
      dom.serialStatusBadge.classList.add('status-pill--connected');
      dom.serialStatusText.textContent = `Arduino USB Conectado • ${BAUD_RATE} bps`;
      dom.btnConnectSerial.classList.add('is-connected');
      dom.connectBtnLabel.textContent = 'Desconectar USB';
    } else if (state.serialConnected) {
      dom.serialStatusBadge.classList.add('status-pill--disconnected');
      dom.serialStatusText.textContent = 'Conectado / Aguardando dados seriais';
      dom.btnConnectSerial.classList.add('is-connected');
      dom.connectBtnLabel.textContent = 'Desconectar USB';
    } else {
      dom.serialStatusBadge.classList.add('status-pill--disconnected');
      dom.serialStatusText.textContent = customDisconnectedText || 'Desconectado / Aguardando dados seriais';
      dom.btnConnectSerial.classList.remove('is-connected');
      dom.connectBtnLabel.textContent = 'Conectar Arduino (USB)';
    }
  }

  function resetSensorVisualsToIdle() {
    dom.usGiantValue.textContent = '--,-';
    dom.irGiantValue.textContent = '--,-';
    dom.parkingDeltaValue.textContent = '--,- cm';
    dom.wbLiveUs.textContent = '--,- cm';
    dom.wbLiveIr.textContent = '--,- cm';

    dom.usProximityBadge.className = 'proximity-badge proximity-badge--idle';
    dom.usProximityBadge.textContent = 'AGUARDANDO DADOS SERIAIS';
    dom.irProximityBadge.className = 'proximity-badge proximity-badge--idle';
    dom.irProximityBadge.textContent = 'AGUARDANDO DADOS SERIAIS';

    dom.panelUltrasonic.classList.remove('is-critical');
    dom.panelInfrared.classList.remove('is-critical');

    dom.usBarsMeter.querySelectorAll('.meter-seg').forEach((seg) => {
      seg.style.backgroundColor = '#CBD5E1';
    });
    dom.irBarsMeter.querySelectorAll('.meter-seg').forEach((seg) => {
      seg.style.backgroundColor = '#CBD5E1';
    });

    dom.usWavesGroup.innerHTML = '';
    dom.irBeamsGroup.innerHTML = '';
  }

  /* --------------------------------------------------------------------------
   * 8. RENDERIZAÇÃO GRÁFICA (AMBIENTE 1: SVG AUTOMOTIVO + ONDAS/FEIXES)
   * -------------------------------------------------------------------------- */
  function getProximityZone(distCm) {
    if (distCm < 20) {
      return {
        level: 'crit',
        stroke: '#DC2626',
        fill: 'rgba(220, 38, 38, 0.24)',
        badgeClass: 'proximity-badge--crit',
        badgeText: 'PARE! CRÍTICO (< 20 cm)',
        activeBars: 6
      };
    }
    if (distCm <= 40) {
      return {
        level: 'warn',
        stroke: '#D97706',
        fill: 'rgba(217, 119, 6, 0.20)',
        badgeClass: 'proximity-badge--warn',
        badgeText: 'ATENÇÃO (20 – 40 cm)',
        activeBars: 4
      };
    }
    return {
      level: 'safe',
      stroke: '#16A34A',
      fill: 'rgba(22, 163, 74, 0.16)',
      badgeClass: 'proximity-badge--safe',
      badgeText: 'SEGURO (> 40 cm)',
      activeBars: 2
    };
  }

  function updateParkingSensorVisuals(type, distCm) {
    const isUs = type === 'us';
    const panel = isUs ? dom.panelUltrasonic : dom.panelInfrared;
    const badge = isUs ? dom.usProximityBadge : dom.irProximityBadge;
    const giantVal = isUs ? dom.usGiantValue : dom.irGiantValue;
    const barsContainer = isUs ? dom.usBarsMeter : dom.irBarsMeter;
    const carGroup = isUs ? dom.usCarGroup : dom.irCarGroup;
    const dimLine = isUs ? dom.usDimLine : dom.irDimLine;

    giantVal.textContent = formatNumberPtBr(distCm, 1);

    const zone = getProximityZone(distCm);

    // Atualiza Badge e Borda Crítica Piscante
    badge.className = `proximity-badge ${zone.badgeClass}`;
    badge.textContent = zone.badgeText;
    panel.classList.toggle('is-critical', zone.level === 'crit');

    // Atualiza Barra de Segmentos de Estacionamento
    const segments = barsContainer.querySelectorAll('.meter-seg');
    segments.forEach((seg, idx) => {
      seg.style.backgroundColor = idx < zone.activeBars ? zone.stroke : '#CBD5E1';
    });

    // Geometria Proporcional na Pista SVG:
    // Parede em x = 690 | Escala = 4.5 px/cm (80 cm -> x=330, 10 cm -> x=645)
    const clampedDist = clamp(distCm, 6, 84);
    const wallX = 690;
    const bumperX = wallX - clampedDist * 4.5;
    const carTranslateX = bumperX - 230; // Traseira do carro está em x_local = 230

    carGroup.setAttribute('transform', `translate(${carTranslateX.toFixed(1)}, 58)`);
    dimLine.setAttribute('x1', bumperX.toFixed(1));
    dimLine.setAttribute('x2', String(wallX - 2));
    dimLine.setAttribute('stroke', zone.stroke);

    if (isUs) {
      renderUltrasonicWaves(bumperX, wallX, zone);
    } else {
      renderInfraredBeams(bumperX, wallX, zone);
    }
  }

  /**
   * Desenha o cone acústico e arcos concêntricos propagantes do HC-SR04 até o obstáculo
   */
  function renderUltrasonicWaves(bumperX, wallX, zone) {
    const centerY = 114;
    const spanX = Math.max(12, wallX - bumperX);
    const halfSpread = clamp(spanX * 0.24, 16, 56);

    let svgMarkup = `
      <polygon
        points="${bumperX.toFixed(1)},${centerY} ${wallX},${(centerY - halfSpread).toFixed(1)} ${wallX},${(centerY + halfSpread).toFixed(1)}"
        fill="${zone.fill}"
      />
    `;

    const stepPx = 22;
    const offset = (state.wavePhase * 3.5) % stepPx;

    for (let d = 10 + offset; d < spanX - 4; d += stepPx) {
      const xArc = bumperX + d;
      const h = clamp(10 + (d / spanX) * halfSpread * 0.92, 10, 54);
      const ctrlX = xArc + 9;
      const opacity = zone.level === 'crit' ? 0.95 : 0.78;

      svgMarkup += `
        <path
          d="M ${xArc.toFixed(1)} ${(centerY - h).toFixed(1)} Q ${ctrlX.toFixed(1)} ${centerY} ${xArc.toFixed(1)} ${(centerY + h).toFixed(1)}"
          fill="none"
          stroke="${zone.stroke}"
          stroke-width="3"
          stroke-linecap="round"
          opacity="${opacity}"
        />
      `;
    }

    dom.usWavesGroup.innerHTML = svgMarkup;
  }

  /**
   * Desenha o feixe óptico emitido (IRED) e o feixe refletido de triangulação (PSD) do Sharp
   */
  function renderInfraredBeams(bumperX, wallX, zone) {
    const emitterY = 106;  // Lente emissora superior
    const receiverY = 122; // Lente receptora PSD inferior
    const hitY = 114;      // Ponto de incidência no alvo

    const blinkOpacity = zone.level === 'crit' && (Math.floor(state.wavePhase / 3) % 2 === 0) ? 0.45 : 0.92;

    dom.irBeamsGroup.innerHTML = `
      <polygon
        points="${bumperX.toFixed(1)},${emitterY} ${wallX},${hitY - 10} ${wallX},${hitY + 10} ${bumperX.toFixed(1)},${receiverY}"
        fill="${zone.fill}"
        opacity="${blinkOpacity}"
      />
      <line
        x1="${bumperX.toFixed(1)}" y1="${emitterY}"
        x2="${wallX - 2}" y2="${hitY}"
        stroke="${zone.stroke}"
        stroke-width="3"
        opacity="${blinkOpacity}"
      />
      <line
        x1="${wallX - 2}" y1="${hitY}"
        x2="${bumperX.toFixed(1)}" y2="${receiverY}"
        stroke="${zone.stroke}"
        stroke-width="2.5"
        stroke-dasharray="7 5"
        opacity="${blinkOpacity}"
      />
      <circle
        cx="${wallX - 2}" cy="${hitY}" r="6.5"
        fill="${zone.stroke}"
        opacity="${blinkOpacity}"
      />
    `;
  }

  /**
   * Atualiza pista visual do alvo no painel óptico conforme o cenário selecionado (Branco Mate vs. Preto Fosco)
   */
  function updateTargetAppearanceForScenario(scenarioId) {
    const sc = SCENARIOS[scenarioId] || SCENARIOS.c1;
    if (sc.darkTarget) {
      dom.irWallSurface.setAttribute('fill', '#1E293B');
      dom.irWallFrontEdge.setAttribute('stroke', '#020617');
    } else {
      dom.irWallSurface.setAttribute('fill', sc.solarGlare ? '#FEF08A' : '#E2E8F0');
      dom.irWallFrontEdge.setAttribute('stroke', '#0F172A');
    }
  }

  /* --------------------------------------------------------------------------
   * 9. LOOP DE RENDERIZAÇÃO DESACOPLADO (60 FPS) + MEDIDOR DE TAXA (Hz)
   * -------------------------------------------------------------------------- */
  function startRenderLoop() {
    function frame() {
      if (state.uiDirty) {
        state.uiDirty = false;
        state.wavePhase = (state.wavePhase + 1) % 360;

        if (state.latestUs !== null && state.latestIr !== null) {
          // Atualiza Ambiente 1
          updateParkingSensorVisuals('us', state.latestUs);
          updateParkingSensorVisuals('ir', state.latestIr);

          const delta = Math.abs(state.latestUs - state.latestIr);
          dom.parkingDeltaValue.textContent = `${formatNumberPtBr(delta, 1)} cm`;

          // Atualiza indicadores rápidos do Ambiente 2
          dom.wbLiveUs.textContent = `${formatNumberPtBr(state.latestUs, 1)} cm`;
          dom.wbLiveIr.textContent = `${formatNumberPtBr(state.latestIr, 1)} cm`;

          // Atualiza Gráfico de Série Temporal
          if (liveChart) {
            liveChart.data.labels = state.telemetryLabels;
            liveChart.data.datasets[0].data = state.telemetryUs;
            liveChart.data.datasets[1].data = state.telemetryIr;
            liveChart.data.datasets[2].data = state.telemetryLabels.map(() => 20);
            liveChart.update('none');
          }
        }

        // Atualiza Rodapé de Debug Serial
        if (state.lastRawLine) {
          dom.serialLastLine.textContent = `Último pacote CSV: ${state.lastRawLine}`;
        }
        dom.serialCounters.textContent = `RX Válidos: ${state.validPackets} | Ignorados: ${state.ignoredPackets}`;
        if (!dom.serialLogDrawer.hidden && !state.logPaused) {
          dom.serialLogPre.textContent = state.logLines.join('\n') || 'Nenhum pacote recebido.';
          dom.serialLogPre.scrollTop = dom.serialLogPre.scrollHeight;
        }
      }
      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);

    // Cálculo de frequência de amostragem (Hz) a cada 1 segundo e detecção de ausência de dados seriais
    setInterval(() => {
      state.currentHz = state.packetsInLastSecond;
      state.packetsInLastSecond = 0;
      dom.serialRateBadge.textContent = `${state.currentHz} Hz`;

      if (state.serialConnected && state.receivingSerialData && Date.now() - state.lastPacketTimestamp > 2500) {
        state.receivingSerialData = false;
        resetSensorVisualsToIdle();
        updateConnectionUI();
      }
    }, 1000);
  }

  /* --------------------------------------------------------------------------
   * 10. AMBIENTE 2: AQUISIÇÃO AMOSTRAL (N=30) E ESTATÍSTICA AUTOMÁTICA (SBC)
   * -------------------------------------------------------------------------- */
  function startSampleCapture() {
    if (state.capturing) return;

    if (!state.serialConnected) {
      alert(
        'Desconectado / Aguardando dados seriais!\n\nConecte o Arduino Uno via USB (115200 bauds) clicando em "Conectar Arduino (USB)" no topo da página antes de capturar a amostra.'
      );
      return;
    }

    if (!state.receivingSerialData) {
      alert(
        'Porta serial conectada, mas nenhum dado está chegando no momento.\n\nVerifique se o sketch está gravado no Arduino Uno e transmitindo a 115200 bauds.'
      );
      return;
    }

    state.capturing = true;
    state.captureScenarioId = dom.expScenarioSelect.value;
    state.captureVReal = Number(dom.expVRealSelect.value);
    state.captureBufferUs = [];
    state.captureBufferIr = [];

    dom.btnCaptureSample.classList.add('is-capturing');
    dom.btnCaptureSample.disabled = true;
    dom.expScenarioSelect.disabled = true;
    dom.expVRealSelect.disabled = true;
    dom.captureBtnLabel.textContent = 'Coletando N=30 leituras...';

    updateCaptureProgressUI(0);
  }

  function updateCaptureProgressUI(count) {
    const pct = Math.round((count / SAMPLE_TARGET_N) * 100);
    dom.captureProgressBar.value = count;
    dom.captureProgressBar.textContent = `${pct}%`;
    dom.captureProgressCount.textContent = `${count} / ${SAMPLE_TARGET_N} (${pct}%)`;

    const sc = SCENARIOS[state.captureScenarioId];
    dom.captureProgressStatus.textContent =
      count < SAMPLE_TARGET_N
        ? `Adquirindo leituras em tempo real para ${sc.code} • V_real = ${state.captureVReal} cm...`
        : `Amostragem concluída (${SAMPLE_TARGET_N} leituras)! Calculando métricas...`;
  }

  function cancelSampleCapture(reasonMessage) {
    state.capturing = false;
    state.captureBufferUs = [];
    state.captureBufferIr = [];

    dom.btnCaptureSample.classList.remove('is-capturing');
    dom.btnCaptureSample.disabled = false;
    dom.expScenarioSelect.disabled = false;
    dom.expVRealSelect.disabled = false;
    dom.captureBtnLabel.textContent = 'Capturar Amostra (N=30 leituras)';

    dom.captureProgressBar.value = 0;
    dom.captureProgressCount.textContent = `0 / ${SAMPLE_TARGET_N} (0%)`;
    dom.captureProgressStatus.textContent = reasonMessage;
  }

  /**
   * Cálculo exato das métricas estatísticas da Tabela 2 do Artigo SBC:
   * - Média Medida: V_medido = (Σ x_i) / N
   * - Erro Absoluto: E_a = |V_medido - V_real|
   * - Erro Percentual: E_p = (|E_a| / V_real) * 100
   * - Desvio Padrão: σ = sqrt( Σ(x_i - x_m)^2 / N )
   */
  function computeSensorMetrics(samples, vReal) {
    const n = samples.length;
    const sum = samples.reduce((acc, val) => acc + val, 0);
    const mean = sum / n;

    const absError = Math.abs(mean - vReal);
    const pctError = (Math.abs(absError) / vReal) * 100;

    const sumSqDiff = samples.reduce((acc, val) => {
      const diff = val - mean;
      return acc + diff * diff;
    }, 0);
    const stdDev = Math.sqrt(sumSqDiff / n);

    return {
      mean,
      ea: absError,
      ep: pctError,
      sigma: stdDev
    };
  }

  function finalizeSampleCapture(sourceLabel = 'Hardware / Serial') {
    state.capturing = false;

    const usSamples = state.captureBufferUs.slice(0, SAMPLE_TARGET_N);
    const irSamples = state.captureBufferIr.slice(0, SAMPLE_TARGET_N);
    const vReal = state.captureVReal;
    const scenarioId = state.captureScenarioId;
    const scenario = SCENARIOS[scenarioId];

    const usStats = computeSensorMetrics(usSamples, vReal);
    const irStats = computeSensorMetrics(irSamples, vReal);

    const record = {
      id: `${scenarioId}_${vReal}`,
      scenarioId,
      scenarioCode: scenario.code,
      scenarioFull: scenario.fullLabel,
      vReal,
      n: SAMPLE_TARGET_N,
      us: usStats,
      ir: irStats,
      source: sourceLabel,
      timestamp: new Date().toLocaleTimeString('pt-BR')
    };

    // Atualiza ponto caso (Cenário, V_real) já exista, mantendo ordenação acadêmica limpa
    const existingIdx = state.records.findIndex(
      (r) => r.scenarioId === scenarioId && r.vReal === vReal
    );
    const wasUpdated = existingIdx !== -1;

    if (wasUpdated) {
      state.records[existingIdx] = record;
    } else {
      state.records.push(record);
    }

    sortAcademicRecords();
    saveRecordsToStorage();

    // Restaura controles
    dom.btnCaptureSample.classList.remove('is-capturing');
    dom.btnCaptureSample.disabled = false;
    dom.expScenarioSelect.disabled = false;
    dom.expVRealSelect.disabled = false;
    dom.captureBtnLabel.textContent = 'Capturar Amostra (N=30 leituras)';

    dom.captureProgressStatus.textContent = wasUpdated
      ? `Ponto atualizado com sucesso: ${scenario.code} • V_real = ${vReal} cm (N = ${SAMPLE_TARGET_N}).`
      : `Amostra registrada com sucesso: ${scenario.code} • V_real = ${vReal} cm (N = ${SAMPLE_TARGET_N}).`;

    updateLatestSummaryCard(record);
    renderAcademicTable();
    updateAcademicCharts();

    // Avanço automático de +10 cm se habilitado
    if (dom.chkAutoAdvance.checked) {
      const idx = DISTANCES_VREAL.indexOf(vReal);
      if (idx >= 0 && idx < DISTANCES_VREAL.length - 1) {
        setSelectedVReal(DISTANCES_VREAL[idx + 1]);
      }
    }
  }

  function sortAcademicRecords() {
    const order = { c1: 1, c2: 2, c3: 3, c4: 4 };
    state.records.sort((a, b) => {
      if (order[a.scenarioId] !== order[b.scenarioId]) {
        return order[a.scenarioId] - order[b.scenarioId];
      }
      return a.vReal - b.vReal;
    });
  }

  function updateLatestSummaryCard(rec) {
    dom.latestCaptureMeta.textContent = `${rec.scenarioCode} • V_real = ${rec.vReal} cm (${rec.timestamp})`;
    dom.latestUsSummary.textContent =
      `V_med: ${formatNumberPtBr(rec.us.mean)} cm | Ep: ${formatNumberPtBr(rec.us.ep)}% | σ: ${formatNumberPtBr(rec.us.sigma)} cm`;
    dom.latestIrSummary.textContent =
      `V_med: ${formatNumberPtBr(rec.ir.mean)} cm | Ep: ${formatNumberPtBr(rec.ir.ep)}% | σ: ${formatNumberPtBr(rec.ir.sigma)} cm`;
  }

  /* --------------------------------------------------------------------------
   * 11. TABELA DINÂMICA E EXPORTAÇÃO CSV / EXCEL BRASIL (; E VÍRGULA DECIMAL)
   * -------------------------------------------------------------------------- */
  function getFilteredRecords() {
    const filterVal = dom.tableFilterScenario.value;
    if (filterVal === 'all') return state.records;
    return state.records.filter((r) => r.scenarioId === filterVal);
  }

  function renderAcademicTable() {
    const filtered = getFilteredRecords();
    dom.recordsCountBadge.textContent =
      `${filtered.length} ${filtered.length === 1 ? 'registro' : 'registros'}`;

    if (filtered.length === 0) {
      dom.resultsTableBody.innerHTML = `
        <tr class="empty-table-row">
          <td colspan="11">
            Nenhum ponto registrado para este filtro. Selecione o Cenário e a Distância Real (V<sub>real</sub>) e clique em <strong>"Capturar Amostra (N=30 leituras)"</strong>.
          </td>
        </tr>
      `;
      return;
    }

    dom.resultsTableBody.innerHTML = filtered
      .map(
        (rec) => `
        <tr>
          <th scope="row" title="${rec.scenarioFull}">
            ${rec.scenarioCode} — ${SCENARIOS[rec.scenarioId].shortTitle}
          </th>
          <td class="num-vreal">${rec.vReal}</td>
          <td class="num-us">${formatNumberPtBr(rec.us.mean, 2)}</td>
          <td class="num-us">${formatNumberPtBr(rec.us.ea, 2)}</td>
          <td class="num-us">${formatNumberPtBr(rec.us.ep, 2)}%</td>
          <td class="num-us">${formatNumberPtBr(rec.us.sigma, 2)}</td>
          <td class="num-ir">${formatNumberPtBr(rec.ir.mean, 2)}</td>
          <td class="num-ir">${formatNumberPtBr(rec.ir.ea, 2)}</td>
          <td class="num-ir">${formatNumberPtBr(rec.ir.ep, 2)}%</td>
          <td class="num-ir">${formatNumberPtBr(rec.ir.sigma, 2)}</td>
          <td>
            <button
              type="button"
              class="row-delete-btn"
              data-delete-id="${rec.id}"
              aria-label="Excluir registro ${rec.scenarioCode} ${rec.vReal} cm"
            >
              Excluir
            </button>
          </td>
        </tr>
      `
      )
      .join('');
  }

  function exportTableToCsvPtBr() {
    const rowsToExport = getFilteredRecords();
    if (rowsToExport.length === 0) {
      alert('Não há dados registrados na tabela para exportar. Realize ao menos uma captura primeiro.');
      return;
    }

    const headers = [
      'Cenario',
      'Descricao do Cenario',
      'V_real (cm)',
      'N Leituras',
      'Media HC-SR04 (cm)',
      'Ea HC-SR04 (cm)',
      'Ep HC-SR04 (%)',
      'Desvio Padrao HC-SR04 (cm)',
      'Media Sharp (cm)',
      'Ea Sharp (cm)',
      'Ep Sharp (%)',
      'Desvio Padrao Sharp (cm)',
      'Origem dos Dados',
      'Horario'
    ];

    const csvLines = [headers.join(';')];

    for (const r of rowsToExport) {
      const cols = [
        r.scenarioCode,
        `"${r.scenarioFull}"`,
        String(r.vReal).replace('.', ','),
        String(r.n),
        formatNumberPtBr(r.us.mean, 3),
        formatNumberPtBr(r.us.ea, 3),
        formatNumberPtBr(r.us.ep, 2),
        formatNumberPtBr(r.us.sigma, 3),
        formatNumberPtBr(r.ir.mean, 3),
        formatNumberPtBr(r.ir.ea, 3),
        formatNumberPtBr(r.ir.ep, 2),
        formatNumberPtBr(r.ir.sigma, 3),
        'Hardware / Serial',
        r.timestamp
      ];
      csvLines.push(cols.join(';'));
    }

    // BOM UTF-8 (\uFEFF) garante abertura direta com acentos corretos no Microsoft Excel Brasil
    const csvContent = '\uFEFF' + csvLines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const filterSuffix = dom.tableFilterScenario.value === 'all' ? 'todos_cenarios' : dom.tableFilterScenario.value;
    const dateStamp = new Date().toISOString().slice(0, 10);

    const link = document.createElement('a');
    link.href = url;
    link.download = `dados_sensores_sbc_${filterSuffix}_${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  /* --------------------------------------------------------------------------
   * 12. PERSISTÊNCIA LOCAL (LOCALSTORAGE)
   * -------------------------------------------------------------------------- */
  function saveRecordsToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.records));
    } catch (_) {
      // Ignora caso armazenamento esteja restrito
    }
  }

  function loadRecordsFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // Garante origem padronizada das capturas via Hardware / Serial
        state.records = parsed
          .filter((r) => r && typeof r.vReal === 'number' && r.us && r.ir)
          .map((r) => ({ ...r, source: 'Hardware / Serial' }));
        sortAcademicRecords();
        if (state.records.length > 0) {
          updateLatestSummaryCard(state.records[state.records.length - 1]);
        }
      }
    } catch (_) {
      state.records = [];
    }
  }

  /* --------------------------------------------------------------------------
   * 13. GRÁFICOS INTERATIVOS (CHART.JS) — OTIMIZADOS PARA PROJETOR
   * -------------------------------------------------------------------------- */
  function initCharts() {
    if (typeof window.Chart === 'undefined') {
      document.querySelectorAll('.chart-canvas-box').forEach((box) => {
        box.innerHTML =
          '<p style="padding:24px;text-align:center;color:#475569;font-weight:600;">Gráfico indisponível no modo sem internet (Chart.js via CDN não carregado). A coleta amostral, os SVGs em tempo real e a exportação CSV funcionam normalmente.</p>';
      });
      return;
    }

    Chart.defaults.color = '#0F172A';
    Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
    Chart.defaults.font.size = 13;

    // 1. Gráfico de Série Temporal em Tempo Real (Ambiente 1)
    const ctxLive = document.getElementById('chart-live-telemetry').getContext('2d');
    liveChart = new Chart(ctxLive, {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          {
            label: 'HC-SR04 (cm)',
            data: [],
            borderColor: '#2563EB',
            backgroundColor: 'rgba(37, 99, 235, 0.1)',
            borderWidth: 3,
            pointRadius: 0,
            tension: 0.2
          },
          {
            label: 'Sharp GP2Y0A21YK0F (cm)',
            data: [],
            borderColor: '#D97706',
            backgroundColor: 'rgba(217, 119, 6, 0.1)',
            borderWidth: 3,
            pointRadius: 0,
            tension: 0.2
          },
          {
            label: 'Alerta Crítico (20 cm)',
            data: [],
            borderColor: '#DC2626',
            borderWidth: 2,
            borderDash: [6, 6],
            pointRadius: 0,
            fill: false
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false }
        },
        scales: {
          x: {
            ticks: { maxTicksLimit: 8, font: { weight: '600' } },
            grid: { color: '#E2E8F0' }
          },
          y: {
            suggestedMin: 0,
            suggestedMax: 90,
            title: { display: true, text: 'Distância (cm)', font: { weight: '700' } },
            ticks: { font: { weight: '700' } },
            grid: { color: '#E2E8F0' }
          }
        }
      }
    });

    // 2. Gráfico de Linearidade V_medido vs. V_real (Ambiente 2)
    const ctxLin = document.getElementById('chart-linearity').getContext('2d');
    linearityChart = new Chart(ctxLin, {
      type: 'line',
      data: {
        labels: DISTANCES_VREAL.map((d) => `${d} cm`),
        datasets: [
          {
            label: 'Referência Ideal (V_medido = V_real)',
            data: DISTANCES_VREAL,
            borderColor: '#475569',
            borderWidth: 2,
            borderDash: [6, 6],
            pointRadius: 3,
            tension: 0
          },
          {
            label: 'HC-SR04 (Média)',
            data: Array(8).fill(null),
            borderColor: '#2563EB',
            backgroundColor: '#2563EB',
            borderWidth: 3.5,
            pointRadius: 5,
            spanGaps: true,
            tension: 0.15
          },
          {
            label: 'Sharp GP2Y0A21YK0F (Média)',
            data: Array(8).fill(null),
            borderColor: '#D97706',
            backgroundColor: '#D97706',
            borderWidth: 3.5,
            pointRadius: 5,
            spanGaps: true,
            tension: 0.15
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top', labels: { font: { weight: '700' } } }
        },
        scales: {
          x: {
            title: { display: true, text: 'Distância Real Gabaritada V_real (cm)', font: { weight: '700' } },
            grid: { color: '#E2E8F0' }
          },
          y: {
            suggestedMin: 0,
            suggestedMax: 90,
            title: { display: true, text: 'Média Medida V_medido (cm)', font: { weight: '700' } },
            grid: { color: '#E2E8F0' }
          }
        }
      }
    });

    // 3. Gráfico de Erro Percentual Ep (%) por Distância (Ambiente 2)
    const ctxErr = document.getElementById('chart-error-pct').getContext('2d');
    errorPctChart = new Chart(ctxErr, {
      type: 'bar',
      data: {
        labels: DISTANCES_VREAL.map((d) => `${d} cm`),
        datasets: [
          {
            label: 'Ep HC-SR04 (%)',
            data: Array(8).fill(null),
            backgroundColor: '#2563EB',
            borderRadius: 5
          },
          {
            label: 'Ep Sharp GP2Y0A21YK0F (%)',
            data: Array(8).fill(null),
            backgroundColor: '#D97706',
            borderRadius: 5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top', labels: { font: { weight: '700' } } }
        },
        scales: {
          x: {
            title: { display: true, text: 'Distância Real Gabaritada V_real (cm)', font: { weight: '700' } },
            grid: { color: '#E2E8F0' }
          },
          y: {
            beginAtZero: true,
            title: { display: true, text: 'Erro Percentual Ep (%)', font: { weight: '700' } },
            grid: { color: '#E2E8F0' }
          }
        }
      }
    });

    updateAcademicCharts();
  }

  function updateAcademicCharts() {
    const activeScenarioId = dom.expScenarioSelect.value;
    const sc = SCENARIOS[activeScenarioId];

    dom.linearityChartSubtitle.textContent = `${sc.code} (${sc.shortTitle}) — Comparação contra a reta ideal (y = x)`;
    dom.errorChartSubtitle.textContent = `${sc.code} (${sc.shortTitle}) — Erro relativo percentual por distância`;

    if (!linearityChart || !errorPctChart) return;

    const scenarioRecords = state.records.filter((r) => r.scenarioId === activeScenarioId);

    const usMeans = DISTANCES_VREAL.map((d) => {
      const found = scenarioRecords.find((r) => r.vReal === d);
      return found ? Number(found.us.mean.toFixed(2)) : null;
    });
    const irMeans = DISTANCES_VREAL.map((d) => {
      const found = scenarioRecords.find((r) => r.vReal === d);
      return found ? Number(found.ir.mean.toFixed(2)) : null;
    });

    const usEp = DISTANCES_VREAL.map((d) => {
      const found = scenarioRecords.find((r) => r.vReal === d);
      return found ? Number(found.us.ep.toFixed(2)) : null;
    });
    const irEp = DISTANCES_VREAL.map((d) => {
      const found = scenarioRecords.find((r) => r.vReal === d);
      return found ? Number(found.ir.ep.toFixed(2)) : null;
    });

    linearityChart.data.datasets[1].data = usMeans;
    linearityChart.data.datasets[2].data = irMeans;
    linearityChart.update();

    errorPctChart.data.datasets[0].data = usEp;
    errorPctChart.data.datasets[1].data = irEp;
    errorPctChart.update();
  }

  /* --------------------------------------------------------------------------
   * 14. SINCRONIZAÇÃO DE CONTROLES E EVENTOS DE INTERFACE
   * -------------------------------------------------------------------------- */
  function setSelectedVReal(vRealNumber) {
    dom.expVRealSelect.value = String(vRealNumber);
    dom.vrealChipBtns.forEach((btn) => {
      btn.classList.toggle('is-selected', Number(btn.dataset.vreal) === vRealNumber);
    });
  }

  function syncScenarioSelections(scenarioId) {
    dom.expScenarioSelect.value = scenarioId;
    updateTargetAppearanceForScenario(scenarioId);
    updateAcademicCharts();
  }

  function bindEvents() {
    // Conexão USB via Web Serial API
    dom.btnConnectSerial.addEventListener('click', toggleSerialConnection);

    // Controles da Bancada Experimental (Ambiente 2)
    dom.expScenarioSelect.addEventListener('change', () => {
      syncScenarioSelections(dom.expScenarioSelect.value);
    });

    dom.expVRealSelect.addEventListener('change', () => {
      setSelectedVReal(Number(dom.expVRealSelect.value));
    });

    dom.vrealChipBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!state.capturing) {
          setSelectedVReal(Number(btn.dataset.vreal));
        }
      });
    });

    dom.btnCaptureSample.addEventListener('click', startSampleCapture);

    // Tabela Acadêmica: Filtro, Exclusão Individual, Limpeza e Exportação CSV
    dom.tableFilterScenario.addEventListener('change', renderAcademicTable);

    dom.resultsTableBody.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-delete-id]');
      if (!delBtn) return;
      const targetId = delBtn.getAttribute('data-delete-id');
      state.records = state.records.filter((r) => r.id !== targetId);
      saveRecordsToStorage();
      renderAcademicTable();
      updateAcademicCharts();
    });

    dom.btnClearTable.addEventListener('click', () => {
      if (state.records.length === 0) return;
      const ok = confirm('Deseja realmente apagar todos os registros coletados na tabela experimental?');
      if (!ok) return;
      state.records = [];
      saveRecordsToStorage();
      dom.latestCaptureMeta.textContent = 'Nenhuma amostra capturada';
      dom.latestUsSummary.textContent = 'V_med: -- | Ep: --% | σ: --';
      dom.latestIrSummary.textContent = 'V_med: -- | Ep: --% | σ: --';
      renderAcademicTable();
      updateAcademicCharts();
    });

    dom.btnExportCsv.addEventListener('click', exportTableToCsvPtBr);

    // Rodapé Serial Debug Drawer
    dom.btnToggleLogDrawer.addEventListener('click', () => {
      const willOpen = dom.serialLogDrawer.hidden;
      dom.serialLogDrawer.hidden = !willOpen;
      dom.btnToggleLogDrawer.setAttribute('aria-expanded', String(willOpen));
      dom.btnToggleLogDrawer.textContent = willOpen ? 'Ocultar Log' : 'Expandir Log';
      if (willOpen) {
        dom.serialLogPre.textContent = state.logLines.join('\n') || 'Nenhum pacote recebido.';
      }
    });

    dom.btnPauseLog.addEventListener('click', () => {
      state.logPaused = !state.logPaused;
      dom.btnPauseLog.setAttribute('aria-pressed', String(state.logPaused));
      dom.btnPauseLog.textContent = state.logPaused ? 'Retomar' : 'Pausar';
    });

    dom.btnClearLog.addEventListener('click', () => {
      state.logLines = [];
      dom.serialLogPre.textContent = 'Log limpo.';
    });

    // Modal Nativo (<dialog>) com Sketch Arduino
    dom.btnOpenFirmware.addEventListener('click', () => {
      dom.firmwareDialog.showModal();
    });

    dom.btnCloseFirmware.addEventListener('click', () => {
      dom.firmwareDialog.close();
    });

    dom.firmwareDialog.addEventListener('click', (e) => {
      if (e.target === dom.firmwareDialog) {
        dom.firmwareDialog.close();
      }
    });

    dom.btnCopyFirmware.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(dom.firmwareCodeBlock.innerText);
        const prev = dom.btnCopyFirmware.textContent;
        dom.btnCopyFirmware.textContent = 'Código Copiado!';
        setTimeout(() => {
          dom.btnCopyFirmware.textContent = prev;
        }, 1800);
      } catch (_) {
        alert('Selecione o código manualmente e pressione Ctrl+C.');
      }
    });
  }

  /* --------------------------------------------------------------------------
   * 15. INICIALIZAÇÃO DA APLICAÇÃO
   * -------------------------------------------------------------------------- */
  function init() {
    checkWebSerialSupport();
    initCarousel();
    loadRecordsFromStorage();
    bindEvents();
    updateTargetAppearanceForScenario('c1');
    renderAcademicTable();
    initCharts();
    resetSensorVisualsToIdle();
    updateConnectionUI('Desconectado / Aguardando dados seriais');
    startRenderLoop();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
