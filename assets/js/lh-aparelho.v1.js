/* LeadHero — sinais técnicos do aparelho e da conexão. v1. Não apagar.
 *
 * O QUE MEDE: só valores agregados e técnicos, de uma lista FECHADA (bateria, memória, núcleos,
 * chip gráfico, tela, idiomas, fuso, conexão, velocidade de carregamento). Vira o bloco
 * "Aparelho e conexão" na ficha do lead, e mais nada: não chega à IA, a mensagem ao lead, à Meta
 * nem ao GA4.
 *
 * PARA ONDE VAI: direto ao porteiro da marca (`https://lh.<marca>/__lh-evento`), que repassa ao
 * LeadHero (`track-event` → tabela `web_visitante_sinais`). Não passa pelo GA4 nem pelo servidor
 * do GTM.
 *
 * ONDE VIVE: tag "HTML personalizado" do GTM nos containers web da Facial e da Corporal, e nas
 * páginas em repositório próprio. Facial Internacional (facialacademyespanol.com, 04/11/2026): cópia
 * nas páginas em repositório próprio, ou tag no container web dela (docs/tracking-gtm-leadhero.md, 13).
 * FSC (fundacoessemcomplicacoes.com.br e institutofsc.com.br, 04/11/2026): pelo injetor
 * `cloudflare/fsc-rastreio-injetor` (`/__lh/aparelho.js`) e por tag nos containers web dela.
 * Fonte: repo nexo, `scripts/rastreio/lh-aparelho.js`, com cópia idêntica no repo lead-vision-buddy.
 * ES5 de propósito: precisa caber no HTML personalizado do GTM.
 *
 * 🔒 O QUE ELE NUNCA FAZ: não lê nada que foi digitado; não pede permissão; não mede canvas,
 * áudio, fontes, sensores nem limites gráficos (a lista do que fica fora está em
 * `docs/tracking-gtm-leadhero.md`, seção 13); não atrasa a página (roda depois do load, em idle);
 * engole qualquer erro. API que o navegador não tem vira chave AUSENTE, nunca falso nem zero.
 * Carregar duas vezes não duplica nada. No máximo 1 medição por dia, neste navegador: o envio normal
 * ou, se a pessoa sair antes dele, o de saída (sem bateria nem client hints, que chegam depois), que
 * gasta o dia. Sem resposta que confirme, repete em outra página, até 3 POSTs por dia. O banco repete
 * o limite (janela privada e cache limpo escapam daqui, não de lá): 1 gravação a cada 20 h.
 */
(function () {
  function inicia() {
    if (window.__lhAparelho) return;
    window.__lhAparelho = 1;

    var MARCAS = ["facialacademy.com.br", "corporalacademy.com.br", "facialacademyespanol.com", "fundacoessemcomplicacoes.com.br", "institutofsc.com.br"];
    var p = String(location.hostname || "").toLowerCase().split(".");
    var duplo = p.length >= 3 && /^(com|net|org|gov|edu)$/.test(p[p.length - 2]) && p[p.length - 1].length === 2;
    var marca = p.slice(duplo ? -3 : -2).join(".");
    if (MARCAS.indexOf(marca) < 0) return;
    var ENDPOINT = "https://lh." + marca + "/__lh-evento";

    // Dia em Brasília (UTC-3 fixo, sem horário de verão desde 2019), também na Facial Internacional:
    // só decide em que hora o limite de 1 por dia vira, e não afirma nada sobre o fuso do lead.
    var CHAVE_DIA = "lh_ap_dia";
    var CHAVE_TENTATIVAS = "lh_ap_tent";
    var TETO_TENTATIVAS = 3;
    var hoje = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
    // "dia:quantas". Pode estourar: quem chama está dentro de try.
    function tentativasDeHoje() {
      var v = String(localStorage.getItem(CHAVE_TENTATIVAS) || "").split(":");
      return v[0] === hoje ? parseInt(v[1], 10) || 0 : 0;
    }
    // Sem localStorage não dá para garantir o "1 vez por dia": não envia.
    try {
      if (localStorage.getItem(CHAVE_DIA) === hoje) return;
      if (tentativasDeHoje() >= TETO_TENTATIVAS) return;
      localStorage.setItem("lh_ap_t", "1");
      localStorage.removeItem("lh_ap_t");
    } catch (e) { return; }

    var n = navigator;
    var enviouCompleto = false;
    var enviouSaida = false;
    var lcp = null;
    var sinais = {};
    var coletou = false;

    function guarda(chave, valor) {
      if (valor === undefined || valor === null || valor === "") return;
      if (typeof valor === "number" && !isFinite(valor)) return;
      sinais[chave] = valor;
    }
    function tenta(fn) { try { fn(); } catch (e) {} }
    function midia(q) {
      if (!window.matchMedia) return null;
      var m = window.matchMedia(q);
      return m && m.media !== "not all" ? m : null;
    }

    // O LCP só existe enquanto a página carrega: o observador liga já, o resto espera o load.
    tenta(function () {
      if (typeof PerformanceObserver !== "function") return;
      new PerformanceObserver(function (lista) {
        var es = lista.getEntries();
        if (es.length) lcp = es[es.length - 1].startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
    });

    function chipGrafico() {
      var c = document.createElement("canvas");
      var gl = c.getContext("webgl") || c.getContext("experimental-webgl");
      if (!gl) return;
      var ext = gl.getExtension("WEBGL_debug_renderer_info");
      if (ext) guarda("gpu", String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "").slice(0, 80));
      // Solta o contexto na hora: o navegador limita quantos ficam abertos.
      var solta = gl.getExtension("WEBGL_lose_context");
      if (solta) solta.loseContext();
    }

    function coletaImediata() {
      if (coletou) return;
      coletou = true;
      tenta(function () { if (typeof n.deviceMemory === "number") guarda("memoria_gb", n.deviceMemory); });
      tenta(function () { if (typeof n.hardwareConcurrency === "number" && n.hardwareConcurrency > 0) guarda("nucleos", n.hardwareConcurrency); });
      tenta(chipGrafico);
      tenta(function () { if (typeof window.devicePixelRatio === "number") guarda("densidade", Math.round(window.devicePixelRatio * 100) / 100); });
      tenta(function () { if (window.screen && screen.width) guarda("tela", screen.width + "x" + screen.height); });
      tenta(function () { if (window.innerWidth) guarda("janela", window.innerWidth + "x" + window.innerHeight); });
      tenta(function () {
        var o = window.screen && screen.orientation && screen.orientation.type;
        if (o) { guarda("orientacao", String(o).split("-")[0]); return; }
        var m = midia("(orientation: landscape)");
        if (m) guarda("orientacao", m.matches ? "landscape" : "portrait");
      });
      tenta(function () {
        var nomes = ["rec2020", "p3", "srgb"];
        for (var i = 0; i < nomes.length; i++) {
          var m = midia("(color-gamut: " + nomes[i] + ")");
          if (m && m.matches) { guarda("gama_cor", nomes[i]); return; }
        }
      });
      tenta(function () { if (typeof n.maxTouchPoints === "number") guarda("toque", n.maxTouchPoints); });
      tenta(function () { guarda("plataforma", n.platform); });
      tenta(function () { guarda("fabricante_nav", n.vendor); });
      tenta(function () {
        var m = midia("(prefers-color-scheme: dark)");
        if (m) guarda("escuro", m.matches);
      });
      tenta(function () { if (n.languages && n.languages.length) guarda("idiomas", Array.prototype.slice.call(n.languages, 0, 5)); });
      tenta(function () { guarda("fuso", Intl.DateTimeFormat().resolvedOptions().timeZone); });
      tenta(function () { if (typeof n.cookieEnabled === "boolean") guarda("cookies", n.cookieEnabled); });
      tenta(function () {
        var c = n.connection;
        if (!c) return;
        if (typeof c.saveData === "boolean") guarda("economia_dados", c.saveData);
        guarda("con_tipo", c.effectiveType);
        // O Chromium devolve 0 quando não tem estimativa: zero não é medida.
        if (typeof c.rtt === "number" && c.rtt > 0) guarda("con_rtt", c.rtt);
        if (typeof c.downlink === "number" && c.downlink > 0) guarda("con_downlink", c.downlink);
        guarda("con_radio", c.type);
      });
      tenta(function () { if (typeof n.onLine === "boolean") guarda("online", n.onLine); });
      tenta(function () {
        var nav = performance.getEntriesByType("navigation")[0];
        if (!nav) return;
        guarda("como_chegou", nav.type);
        // Nem todo iPhone tem LCP: o tempo de carregamento é o que sobra nesses.
        var fim = nav.loadEventEnd > 0 ? nav.loadEventEnd : nav.domContentLoadedEventEnd;
        if (fim > 0) guarda("carga_ms", Math.round(fim));
      });
      tenta(function () { if (typeof n.webdriver === "boolean") guarda("robo", n.webdriver); });
    }

    function postar() {
      tenta(function () { if (lcp !== null) guarda("lcp_ms", Math.round(lcp)); });
      return fetch(ENDPOINT, {
        method: "POST",
        credentials: "include",
        keepalive: true,
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ evento: "aparelho_sinais", sinais: sinais }),
      });
    }

    function marcaDia() {
      try { localStorage.setItem(CHAVE_DIA, hoje); } catch (e) {}
    }

    function enviarCompleto() {
      if (enviouCompleto || enviouSaida) return;
      enviouCompleto = true;
      // A tentativa conta antes do POST: `skipped` e erro não marcam o dia, e sem teto cada página
      // repetiria o envio e o contexto WebGL.
      try {
        localStorage.setItem(CHAVE_TENTATIVAS, hoje + ":" + (tentativasDeHoje() + 1));
      } catch (e) { return; }
      var r;
      try { r = postar(); } catch (e) { return; }
      if (!r || !r.then) return;
      r.then(function (resp) {
        if (!resp) return null;
        // 403 é o porteiro recusando (interruptor desligado, cópia do Worker sem a rota): insistir a
        // cada página só gera tráfego inútil, e amanhã tenta de novo.
        if (resp.status === 403) { marcaDia(); return null; }
        if (!resp.ok) return null;
        return resp.json();
      }).then(function (j) {
        // A 1ª visita pode chegar sem o id do visitante (`skipped`). A marca confirma o aceite do
        // porteiro, não a gravação: ele responde antes de a edge terminar.
        if (j && j.ok && !j.skipped) marcaDia();
      }).then(null, function () {});
    }

    // Saindo da página a resposta pode nunca voltar: a marca do dia sai ANTES do envio, e esta é a
    // medição do dia. Sem ela, cada saída rápida seria um POST novo.
    function enviarSaida() {
      if (enviouCompleto || enviouSaida) return;
      enviouSaida = true;
      try {
        if (localStorage.getItem(CHAVE_DIA) === hoje) return;
        localStorage.setItem(CHAVE_DIA, hoje);
      } catch (e) { return; }
      var r;
      try { r = postar(); } catch (e) { return; }
      if (r && r.then) r.then(null, function () {});
    }

    function aoSair() {
      tenta(coletaImediata);
      tenta(enviarSaida);
    }
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") aoSair(); });
    window.addEventListener("pagehide", aoSair);

    // Bateria e client hints são promessas: cada uma corre contra 1 s, e a que perde fica ausente.
    function comTeto(promessa, aoChegar) {
      return new Promise(function (ok) {
        var feito = false;
        function fim() { if (!feito) { feito = true; ok(); } }
        setTimeout(fim, 1000);
        promessa.then(function (v) { if (!feito) tenta(function () { aoChegar(v); }); fim(); }, fim);
      });
    }

    function coletaDemorada() {
      var espera = [];
      tenta(function () {
        if (typeof n.getBattery !== "function") return;
        espera.push(comTeto(n.getBattery(), function (b) {
          if (typeof b.level === "number") guarda("bateria_pct", Math.round(b.level * 100));
          if (typeof b.charging === "boolean") guarda("carregando", b.charging);
        }));
      });
      tenta(function () {
        var uad = n.userAgentData;
        if (!uad || typeof uad.getHighEntropyValues !== "function") return;
        espera.push(comTeto(uad.getHighEntropyValues(["model", "platformVersion"]), function (v) {
          guarda("ch_modelo", v.model);
          guarda("ch_plataforma", v.platform);
          guarda("ch_versao", v.platformVersion);
        }));
      });
      return Promise.all(espera);
    }

    function roda() {
      if (enviouCompleto || enviouSaida) return;
      tenta(coletaImediata);
      var depois;
      try { depois = coletaDemorada(); } catch (e) { depois = Promise.resolve(); }
      depois.then(enviarCompleto, enviarCompleto);
    }
    function emIdle() {
      if (window.requestIdleCallback) window.requestIdleCallback(roda, { timeout: 2000 });
      else setTimeout(roda, 0);
    }
    function depoisDoLoad() { setTimeout(emIdle, 2500); }

    if (document.readyState === "complete") depoisDoLoad();
    else window.addEventListener("load", depoisDoLoad);
  }
  try { inicia(); } catch (e) {}
})();
