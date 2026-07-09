const pedidosMap = new Map();
const historicoMap = new Map();
const numerosPedidoMap = new Map();
const pedidosImpressos = new Set();
let audioCtx = null;
let pedidoEditandoId = null;
const STORAGE_IMPRESSOS = "ilario_pedidos_impressos";

function carregarPedidosImpressos() {
  try {
    const salvos = JSON.parse(
      sessionStorage.getItem(STORAGE_IMPRESSOS) || "[]",
    );
    salvos.forEach((id) => pedidosImpressos.add(id));
  } catch (e) {}
}

function salvarPedidosImpressos() {
  sessionStorage.setItem(
    STORAGE_IMPRESSOS,
    JSON.stringify([...pedidosImpressos]),
  );
}

function sincronizarPedidosImpressos() {
  [...pedidosImpressos].forEach((id) => {
    if (!pedidosMap.has(id)) pedidosImpressos.delete(id);
  });
  salvarPedidosImpressos();
}

/* =========================
   UTIL
========================= */

function normalizarTipo(tipo) {
  const t = (tipo || "").toString().trim().toLowerCase();
  if (t === "retirada") return "retirada";
  return "entrega";
}

function normalizarPedido(pedido) {
  return {
    ...pedido,
    nome: pedido.nome || pedido.nome_cliente || "",
    pedido: pedido.pedido || pedido.descricao_pedido || "",
    pagamento: pedido.pagamento || pedido.forma_pagamento || "-",
  };
}

function formatarHora(iso) {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatarDataHora(iso) {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatarMoeda(valor) {
  return "R$ " + (parseFloat(valor) || 0).toFixed(2).replace(".", ",");
}

function montarPagamentoTexto(pedido) {
  return pedido.pagamento || "-";
}

function obterNumeroPedido(pedido) {
  if (pedido.numero_pedido != null) return pedido.numero_pedido;
  if (numerosPedidoMap.has(pedido.id)) return numerosPedidoMap.get(pedido.id);
  return null;
}

function formatarNumeroPedido(pedido) {
  const num = obterNumeroPedido(pedido);
  if (num == null) return "";
  return "PEDIDO #" + String(num).padStart(4, "0");
}

function formatarNumeroPedidoCurto(pedido) {
  const num = obterNumeroPedido(pedido);
  if (num == null) return "";
  return "#" + String(num).padStart(4, "0");
}

function registrarNumeroPedido(pedido) {
  if (pedido.numero_pedido != null) {
    numerosPedidoMap.set(pedido.id, pedido.numero_pedido);
    return;
  }
  if (numerosPedidoMap.has(pedido.id)) return;
  const max = Math.max(0, ...numerosPedidoMap.values());
  numerosPedidoMap.set(pedido.id, max + 1);
}

async function marcarComoImpresso(id, btnEl) {
  // marca localmente para resposta imediata e envia ao servidor para sincronizar com outros painéis
  try {
    pedidosImpressos.add(id);
    salvarPedidosImpressos();
    if (btnEl) btnEl.classList.add("impresso");

    // atualiza mapa local para refletir imediatamente
    const p = pedidosMap.get(id);
    if (p) p.impresso = true;

    await window.supabaseClient
      .from("pedidos")
      .update({ impresso: true })
      .eq("id", id);
  } catch (e) {
    console.error("Erro ao marcar impresso:", e);
  }
}

async function toggleSelecionado(id, btnEl) {
  try {
    const pedido = pedidosMap.get(id);
    const novo = !(pedido && pedido.selecionado);

    // feedback imediato
    if (pedido) pedido.selecionado = novo;
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.classList.toggle("selecionado", novo);
      btnEl.style.background = novo ? "#4caf50" : "#ccc";
    }

    const { error } = await window.supabaseClient
      .from("pedidos")
      .update({ selecionado: novo })
      .eq("id", id);

    if (error) alert(error.message);
  } catch (e) {
    console.error("Erro toggleSelecionado:", e);
  } finally {
    if (btnEl) btnEl.disabled = false;
  }
}

/* =========================
   SOM
========================= */

function tocarSomNovoPedido() {
  try {
    if (!audioCtx)
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.frequency.setValueAtTime(880, audioCtx.currentTime);
    osc.frequency.setValueAtTime(1100, audioCtx.currentTime + 0.1);
    osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.2);

    gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.4);

    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + 0.4);
  } catch (e) {}
}

/* =========================
   CONTADORES
========================= */

function atualizarContadores() {
  const entregas = [...pedidosMap.values()].filter(
    (p) => normalizarTipo(p.tipo_pedido) === "entrega",
  ).length;

  const retiradas = [...pedidosMap.values()].filter(
    (p) => normalizarTipo(p.tipo_pedido) === "retirada",
  ).length;

  document.getElementById("contadorEntregas").textContent =
    entregas + " pedido(s)";

  document.getElementById("contadorRetiradas").textContent =
    retiradas + " pedido(s)";
}

/* =========================
   IMPRESSÃO RAWBT
========================= */

function imprimirTermica(pedido) {
  const valorPedido = parseFloat(pedido.valor) || 0;
  const taxaEntrega = parseFloat(pedido.taxa_entrega) || 0;
  const numeroTexto = formatarNumeroPedido(pedido);
  const pagamentoTexto = montarPagamentoTexto(pedido);

  const texto = `
========================
${numeroTexto || "        PEDIDO"}
========================

Nome: ${pedido.nome}
Telefone: ${pedido.telefone || "-"}

>> ENDEREÇO:
${pedido.endereco || "-"}

------------------------
>> PEDIDO:
${pedido.pedido || "-"}

------------------------
>> TAXA DE ENTREGA:
${formatarMoeda(taxaEntrega)}
========================

>> VALOR:
${formatarMoeda(valorPedido)}

>> PAGAMENTO:
${pagamentoTexto}


`;

  const url = "rawbt:" + encodeURIComponent(texto);
  window.location.href = url;
}

/* =========================
   CARD
========================= */

function criarCardPedido(pedido, isNovo) {
  const card = document.createElement("div");

  const tipo = normalizarTipo(pedido.tipo_pedido);
  card.className = `pedido-card ${tipo}` + (isNovo ? " novo" : "");
  card.dataset.id = pedido.id;

  const valorPedido = parseFloat(pedido.valor) || 0;
  const numeroHtml = formatarNumeroPedidoCurto(pedido)
    ? `<span class="pedido-numero">${formatarNumeroPedidoCurto(pedido)} <button class="btn-selecionar ${pedido.selecionado ? "selecionado" : ""}" data-acao="selecionar" title="Em preparo" style="margin-left:6px;padding:3px 6px;border-radius:4px;background:${pedido.selecionado ? "#4caf50" : "#ccc"};color:#fff;border:none;cursor:pointer;font-size:12px">EM PREPARO</button></span>`
    : "";

  let infoHtml = "";

  // INFO BASE (sempre)
  if (pedido.telefone) {
    infoHtml += `<div><span class="label">Tel:</span> ${pedido.telefone}</div>`;
  }

  if (pedido.endereco) {
    infoHtml += `<div><span class="label">Endereço:</span> ${pedido.endereco}</div>`;
  }

  // RETIRADA: só nome + pedido (visualmente forte)
  if (tipo === "retirada") {
    infoHtml += `<div class="pedido-grande">${pedido.pedido || "-"}</div>`;
  } else {
    if (pedido.pedido) {
      infoHtml += `<div><span class="label">Pedido:</span> ${pedido.pedido}</div>`;
    }
  }

  const valoresHtml =
    tipo === "retirada"
      ? ""
      : `
    <div class="pedido-valores">
      <div>Valor do pedido: ${formatarMoeda(valorPedido)}</div>
      <div>Taxa de entrega: ${formatarMoeda(pedido.taxa_entrega)}</div>
      <div class="total">TOTAL: ${formatarMoeda(valorPedido)}</div>
      <div><span class="label">Pagamento:</span> ${montarPagamentoTexto(pedido)}</div>
    </div>
  `;

  const acoesHtml = `
    <div class="pedido-acoes">
      <button class="btn-editar" data-acao="editar">✏️ Editar</button>
      <button class="btn-imprimir${pedido.impresso || pedidosImpressos.has(pedido.id) ? " impresso" : ""}" data-acao="imprimir">🖨 Imprimir</button>
      <button class="btn-concluir" data-acao="concluir">✓ Concluído</button>
    </div>
  `;

  card.innerHTML = `
    <div class="pedido-header">
      <div>
        ${numeroHtml}
        <strong class="${tipo === "retirada" ? "nome-grande" : ""}">${pedido.nome}</strong>
      </div>
      <span class="pedido-hora">${formatarHora(pedido.created_at)}</span>
    </div>

    <div class="pedido-info">${infoHtml}</div>

    ${valoresHtml}

    ${acoesHtml}
  `;

  card
    .querySelector('[data-acao="editar"]')
    ?.addEventListener("click", () => abrirModalEditar(pedido));

  card
    .querySelector('[data-acao="imprimir"]')
    ?.addEventListener("click", (e) => {
      marcarComoImpresso(pedido.id, e.currentTarget);
      imprimirTermica(pedido);
    });

  card
    .querySelector('[data-acao="selecionar"]')
    ?.addEventListener("click", (e) => {
      toggleSelecionado(pedido.id, e.currentTarget);
    });

  card
    .querySelector('[data-acao="concluir"]')
    ?.addEventListener("click", () => concluirPedido(pedido.id, card));

  return card;
}

/* =========================
   HISTÓRICO
========================= */

function criarItemHistorico(pedido) {
  const item = document.createElement("div");
  item.className = "historico-item";
  item.dataset.id = pedido.id;

  const tipo = normalizarTipo(pedido.tipo_pedido);
  const tipoLabel = tipo === "retirada" ? "Retirada" : "Entrega";
  const tipoClass =
    tipo === "retirada" ? "historico-tipo-retirada" : "historico-tipo-entrega";

  item.innerHTML = `
    <span class="historico-num">${formatarNumeroPedidoCurto(pedido) || "-"}</span>
    <span><span class="historico-label">Nome: </span>${pedido.nome}</span>
    <span class="${tipoClass}"><span class="historico-label">Tipo: </span>${tipoLabel}</span>
    <span><span class="historico-label">Pedido: </span>${pedido.pedido || "-"}</span>
    <span><span class="historico-label">Data/Hora: </span>${formatarDataHora(pedido.created_at)}</span>
    <span><span class="historico-label">Valor: </span>${formatarMoeda(pedido.valor)}</span>
  `;

  return item;
}

function renderizarHistorico() {
  const container = document.getElementById("listaHistorico");
  const vazioEl = document.getElementById("vazioHistorico");
  container.innerHTML = "";

  const pedidos = [...historicoMap.values()].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at),
  );

  pedidos.forEach((p) => {
    container.appendChild(criarItemHistorico(p));
  });

  vazioEl.classList.toggle("hidden", pedidos.length > 0);
}

function adicionarAoHistorico(pedido) {
  pedido = normalizarPedido(pedido);
  registrarNumeroPedido(pedido);
  historicoMap.set(pedido.id, pedido);
  renderizarHistorico();
}

async function excluirHistorico() {
  if (!confirm("Tem certeza que deseja excluir todo o histórico?")) return;

  const { error } = await window.supabaseClient
    .from("pedidos")
    .delete()
    .eq("status", "concluido");

  if (error) {
    alert(error.message);
    return;
  }

  historicoMap.clear();
  renderizarHistorico();
}

/* =========================
   LISTA
========================= */

function renderizarLista(tipo, containerId) {
  const container = document.getElementById(containerId);
  container.innerHTML = "";

  const pedidos = [...pedidosMap.values()]
    .filter((p) => normalizarTipo(p.tipo_pedido) === tipo)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  pedidos.forEach((p) => {
    container.appendChild(criarCardPedido(p, false));
  });
}

function renderizarTudo() {
  renderizarLista("entrega", "listaEntregas");
  renderizarLista("retirada", "listaRetiradas");
  atualizarContadores();
}

/* =========================
   PEDIDOS
========================= */

function adicionarPedido(pedido, isNovo) {
  pedido = normalizarPedido(pedido);
  if (pedido.status !== "novo") return;
  if (pedidosMap.has(pedido.id)) return;

  registrarNumeroPedido(pedido);
  pedidosMap.set(pedido.id, pedido);

  const containerId =
    normalizarTipo(pedido.tipo_pedido) === "retirada"
      ? "listaRetiradas"
      : "listaEntregas";

  const container = document.getElementById(containerId);

  const card = criarCardPedido(pedido, isNovo);
  container.insertBefore(card, container.firstChild);

  atualizarContadores();

  if (isNovo) {
    tocarSomNovoPedido();
    setTimeout(() => card.classList.remove("novo"), 600);
  }
}

function removerPedido(id) {
  pedidosMap.delete(id);
  pedidosImpressos.delete(id);
  salvarPedidosImpressos();

  const card = document.querySelector(`.pedido-card[data-id="${id}"]`);
  if (card) card.remove();

  atualizarContadores();
}

/* =========================
   CONCLUIR
========================= */

async function concluirPedido(id, cardEl) {
  const btn = cardEl.querySelector('[data-acao="concluir"]');

  btn.disabled = true;
  btn.textContent = "...";

  const { error } = await window.supabaseClient
    .from("pedidos")
    .update({ status: "concluido" })
    .eq("id", id);

  if (error) {
    btn.disabled = false;
    btn.textContent = "✓ Concluído";
    alert(error.message);
    return;
  }

  const pedido = pedidosMap.get(id);
  if (pedido) {
    adicionarAoHistorico({ ...pedido, status: "concluido" });
  }

  removerPedido(id);
}

/* =========================
   EDITAR PEDIDO
========================= */

function getEditTipoPedido() {
  const selecionado = document.querySelector(
    'input[name="editTipoPedido"]:checked',
  );
  return selecionado ? selecionado.value : "entrega";
}

function toggleEditTipoPedido() {
  const isEntrega = getEditTipoPedido() === "entrega";
  document
    .getElementById("editBlocoEndereco")
    .classList.toggle("hidden", !isEntrega);
  document
    .getElementById("editBlocoTaxaEntrega")
    .classList.toggle("hidden", !isEntrega);
}

function toggleEditTroco() {
  const pagamento = document.getElementById("editPagamento").value;
  const blocoTroco = document.getElementById("editBlocoTroco");
  blocoTroco.classList.toggle("hidden", pagamento !== "DINHEIRO");

  if (pagamento !== "DINHEIRO") {
    document.getElementById("editPrecisaTroco").value = "Não";
    document.getElementById("editBlocoTrocoValor").classList.add("hidden");
  }
}

function toggleEditTrocoValor() {
  const precisaTroco = document.getElementById("editPrecisaTroco").value;
  document
    .getElementById("editBlocoTrocoValor")
    .classList.toggle("hidden", precisaTroco !== "Sim");
}

function montarPagamentoEdicao() {
  const pagamento = document.getElementById("editPagamento").value;
  if (pagamento !== "DINHEIRO") return pagamento;

  const precisaTroco =
    document.getElementById("editPrecisaTroco").value === "Sim";
  const trocoPara = document.getElementById("editTrocoPara").value;

  if (precisaTroco && trocoPara) {
    return (
      pagamento +
      " - TROCO PARA R$ " +
      parseFloat(trocoPara).toFixed(2).replace(".", ",")
    );
  }

  return pagamento + " - SEM TROCO";
}

function parsePagamento(texto) {
  const t = (texto || "").trim();
  if (!t || t === "-") {
    return { pagamento: "DINHEIRO", precisaTroco: "Não", trocoPara: "" };
  }

  if (t.startsWith("DINHEIRO")) {
    const match = t.match(/TROCO PARA R\$\s*([\d,]+)/i);
    if (match) {
      return {
        pagamento: "DINHEIRO",
        precisaTroco: "Sim",
        trocoPara: match[1].replace(",", "."),
      };
    }
    return { pagamento: "DINHEIRO", precisaTroco: "Não", trocoPara: "" };
  }

  if (t === "PAGO - OK" || t === "COBRAR NO CARTÃO") {
    return { pagamento: t, precisaTroco: "Não", trocoPara: "" };
  }

  return { pagamento: t, precisaTroco: "Não", trocoPara: "" };
}

function coletarDadosEdicao() {
  const tipoPedido = getEditTipoPedido();
  const isEntrega = tipoPedido === "entrega";

  return {
    nome: document.getElementById("editNome").value.trim(),
    endereco: isEntrega
      ? document.getElementById("editEndereco").value.trim()
      : null,
    telefone: document.getElementById("editTelefone").value.trim() || null,
    pedido: document.getElementById("editPedido").value.trim() || null,
    valor: parseFloat(document.getElementById("editValor").value) || 0,
    taxa_entrega: isEntrega
      ? parseFloat(document.getElementById("editTaxaEntrega").value) || 0
      : 0,
    pagamento: montarPagamentoEdicao(),
    tipo_pedido: tipoPedido,
    status: "novo",
  };
}

function popularFormularioEdicao(pedido) {
  pedido = normalizarPedido(pedido);
  const tipo = normalizarTipo(pedido.tipo_pedido);
  const pag = parsePagamento(pedido.pagamento);

  document.getElementById("editNumeroPedido").textContent =
    formatarNumeroPedidoCurto(pedido)
      ? "(" + formatarNumeroPedidoCurto(pedido) + ")"
      : "";

  document.querySelector(
    `input[name="editTipoPedido"][value="${tipo}"]`,
  ).checked = true;

  document.getElementById("editNome").value = pedido.nome || "";
  document.getElementById("editEndereco").value = pedido.endereco || "";
  document.getElementById("editTelefone").value = pedido.telefone || "";
  document.getElementById("editPedido").value = pedido.pedido || "";
  document.getElementById("editTaxaEntrega").value = pedido.taxa_entrega || "";
  document.getElementById("editValor").value = pedido.valor || "";
  document.getElementById("editPagamento").value = pag.pagamento;
  document.getElementById("editPrecisaTroco").value = pag.precisaTroco;
  document.getElementById("editTrocoPara").value = pag.trocoPara;

  toggleEditTipoPedido();
  toggleEditTroco();
  toggleEditTrocoValor();
}

function abrirModalEditar(pedido) {
  pedidoEditandoId = pedido.id;
  popularFormularioEdicao(pedido);

  const msg = document.getElementById("msgEditar");
  msg.textContent = "";
  msg.className = "msg-editar";

  document.getElementById("modalEditar").classList.remove("hidden");
  document.getElementById("editNome").focus();
}

function fecharModalEditar() {
  pedidoEditandoId = null;
  document.getElementById("modalEditar").classList.add("hidden");
  document.getElementById("formEditar").reset();
}

async function salvarEdicaoPedido(e) {
  e.preventDefault();

  if (!pedidoEditandoId) return;

  const msg = document.getElementById("msgEditar");
  const btn = document.getElementById("btnSalvarEditar");
  const dados = coletarDadosEdicao();

  msg.className = "msg-editar";

  if (!dados.nome) {
    msg.textContent = "Preencha o nome do cliente!";
    msg.classList.add("erro");
    return;
  }

  if (dados.tipo_pedido === "entrega" && !dados.endereco) {
    msg.textContent = "Para entrega, o endereço é obrigatório!";
    msg.classList.add("erro");
    return;
  }

  btn.disabled = true;
  msg.textContent = "Salvando...";

  const { data, error } = await window.supabaseClient
    .from("pedidos")
    .update(dados)
    .eq("id", pedidoEditandoId)
    .eq("status", "novo")
    .select()
    .single();

  if (error) {
    msg.textContent = "Erro ao salvar: " + error.message;
    msg.classList.add("erro");
    btn.disabled = false;
    return;
  }

  atualizarPedidoNoPainel(normalizarPedido(data));

  msg.textContent = "Pedido atualizado!";
  msg.classList.add("sucesso");
  btn.disabled = false;

  setTimeout(fecharModalEditar, 600);
}

function atualizarPedidoNoPainel(pedido) {
  if (pedido.status !== "novo") return;

  pedidosImpressos.delete(pedido.id);
  salvarPedidosImpressos();

  registrarNumeroPedido(pedido);
  pedidosMap.set(pedido.id, pedido);

  const cardAntigo = document.querySelector(
    `.pedido-card[data-id="${pedido.id}"]`,
  );
  if (cardAntigo) cardAntigo.remove();

  const containerId =
    normalizarTipo(pedido.tipo_pedido) === "retirada"
      ? "listaRetiradas"
      : "listaEntregas";

  const container = document.getElementById(containerId);
  const card = criarCardPedido(pedido, false);
  container.insertBefore(card, container.firstChild);

  atualizarContadores();
}

/* =========================
   CARREGAR
========================= */

async function carregarNumerosPedido() {
  const { data, error } = await window.supabaseClient
    .from("pedidos")
    .select("id, numero_pedido, created_at")
    .order("created_at", { ascending: true });

  if (error) {
    const { data: dataFallback } = await window.supabaseClient
      .from("pedidos")
      .select("id, created_at")
      .order("created_at", { ascending: true });

    if (dataFallback) {
      dataFallback.forEach((p, idx) => numerosPedidoMap.set(p.id, idx + 1));
    }
    return;
  }

  data.forEach((p, idx) => {
    numerosPedidoMap.set(
      p.id,
      p.numero_pedido != null ? p.numero_pedido : idx + 1,
    );
  });
}

async function carregarPedidos() {
  const { data, error } = await window.supabaseClient
    .from("pedidos")
    .select("*")
    .eq("status", "novo")
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);
    return;
  }

  pedidosMap.clear();
  data.forEach((p) => {
    p = normalizarPedido(p);
    registrarNumeroPedido(p);
    pedidosMap.set(p.id, p);
  });

  sincronizarPedidosImpressos();
  renderizarTudo();
}

async function carregarHistorico() {
  const { data, error } = await window.supabaseClient
    .from("pedidos")
    .select("*")
    .eq("status", "concluido")
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);
    return;
  }

  historicoMap.clear();
  data.forEach((p) => {
    p = normalizarPedido(p);
    registrarNumeroPedido(p);
    historicoMap.set(p.id, p);
  });

  renderizarHistorico();
}

/* =========================
   REALTIME
========================= */

function iniciarRealtime() {
  const statusEl = document.getElementById("statusConexao");

  window.supabaseClient
    .channel("pedidos-painel")
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "pedidos",
      },
      (payload) => adicionarPedido(payload.new, true),
    )

    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "pedidos",
      },
      (payload) => {
        if (payload.new.status === "concluido") {
          adicionarAoHistorico(normalizarPedido(payload.new));
          if (pedidosMap.has(payload.new.id)) {
            removerPedido(payload.new.id);
          }
        } else if (
          payload.new.status === "novo" &&
          pedidosMap.has(payload.new.id)
        ) {
          atualizarPedidoNoPainel(normalizarPedido(payload.new));
        }
      },
    )

    .on(
      "postgres_changes",
      {
        event: "DELETE",
        schema: "public",
        table: "pedidos",
      },
      (payload) => {
        if (historicoMap.has(payload.old.id)) {
          historicoMap.delete(payload.old.id);
          renderizarHistorico();
        }
      },
    )

    .subscribe((status) => {
      statusEl.textContent =
        status === "SUBSCRIBED" ? "● Ao vivo" : "● Offline";

      statusEl.className = status === "SUBSCRIBED" ? "online" : "offline";
    });

  window.supabaseClient
    .channel("ilario-alerta")
    .on("broadcast", { event: "chamar_atencao" }, (payload) => {
      const message = payload?.payload?.message || "";
      mostrarPopupAtencao(message);
    })
    .subscribe();
}

/* =========================
   POPUP ATENÇÃO
========================= */

function mostrarPopupAtencao(message) {
  const popup = document.getElementById("popupAtencao");
  if (!popup) return;
  const msgEl = document.getElementById("popupAtencaoMensagem");
  if (msgEl)
    msgEl.textContent =
      message && message.length ? message : "Chamada da central de pedidos";

  popup.classList.remove("hidden");
  tocarSomNovoPedido();
  setTimeout(tocarSomNovoPedido, 400);
}

function fecharPopupAtencao() {
  document.getElementById("popupAtencao")?.classList.add("hidden");
}

/* =========================
   REFRESH AUTOMÁTICO
========================= */

async function atualizarPainel() {
  await carregarNumerosPedido();
  await carregarPedidos();
  await carregarHistorico();
}

function iniciarRefreshAutomatico() {
  setInterval(atualizarPainel, 7000);
}

/* =========================
   INIT
========================= */

document.addEventListener("DOMContentLoaded", async () => {
  carregarPedidosImpressos();

  document.body.addEventListener(
    "click",
    () => {
      if (!audioCtx)
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    },
    { once: true },
  );

  document
    .getElementById("btnExcluirHistorico")
    ?.addEventListener("click", excluirHistorico);

  document
    .getElementById("btnFecharAtencao")
    ?.addEventListener("click", fecharPopupAtencao);

  document
    .getElementById("btnFecharModal")
    ?.addEventListener("click", fecharModalEditar);

  document
    .getElementById("btnCancelarEditar")
    ?.addEventListener("click", fecharModalEditar);

  document
    .getElementById("formEditar")
    ?.addEventListener("submit", salvarEdicaoPedido);

  document.querySelectorAll('input[name="editTipoPedido"]').forEach((radio) => {
    radio.addEventListener("change", toggleEditTipoPedido);
  });

  document
    .getElementById("editPagamento")
    ?.addEventListener("change", toggleEditTroco);

  document
    .getElementById("editPrecisaTroco")
    ?.addEventListener("change", toggleEditTrocoValor);

  document.getElementById("modalEditar")?.addEventListener("click", (e) => {
    if (e.target.id === "modalEditar") fecharModalEditar();
  });

  await carregarNumerosPedido();
  await carregarPedidos();
  await carregarHistorico();
  iniciarRealtime();
  iniciarRefreshAutomatico();
});
