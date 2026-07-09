function getTipoPedido() {
  const selecionado = document.querySelector(
    'input[name="tipoPedido"]:checked',
  );
  return selecionado ? selecionado.value : "entrega";
}

function toggleTipoPedido() {
  const isEntrega = getTipoPedido() === "entrega";

  document
    .getElementById("blocoEndereco")
    .classList.toggle("hidden", !isEntrega);
  document
    .getElementById("blocoTaxaEntrega")
    .classList.toggle("hidden", !isEntrega);
}

function toggleTroco() {
  const pagamento = document.getElementById("pagamento").value;
  const blocoTroco = document.getElementById("blocoTroco");

  blocoTroco.classList.toggle("hidden", pagamento !== "DINHEIRO");

  if (pagamento !== "DINHEIRO") {
    document.getElementById("precisaTroco").value = "Não";
    document.getElementById("blocoTrocoValor").classList.add("hidden");
  }
}

function toggleTrocoValor() {
  const precisaTroco = document.getElementById("precisaTroco").value;
  document
    .getElementById("blocoTrocoValor")
    .classList.toggle("hidden", precisaTroco !== "Sim");
}

function montarPagamentoSalvar() {
  const pagamento = document.getElementById("pagamento").value;
  if (pagamento !== "DINHEIRO") return pagamento;

  const precisaTroco = document.getElementById("precisaTroco").value === "Sim";
  const trocoPara = document.getElementById("trocoPara").value;

  if (precisaTroco && trocoPara) {
    return (
      pagamento +
      " - TROCO PARA R$ " +
      parseFloat(trocoPara).toFixed(2).replace(".", ",")
    );
  }

  return pagamento + " - SEM TROCO";
}

/* =========================
   COLETAR DADOS (CORRIGIDO)
========================= */
function coletarDadosFormulario() {
  const tipoPedido = getTipoPedido();
  const isEntrega = tipoPedido === "entrega";

  return {
    nome: document.getElementById("nome").value.trim(),
    endereco: isEntrega
      ? document.getElementById("endereco").value.trim()
      : null,
    telefone: document.getElementById("telefone").value.trim() || null,
    pedido: document.getElementById("pedido").value.trim() || null,
    valor: parseFloat(document.getElementById("valor").value) || 0,
    taxa_entrega: isEntrega
      ? parseFloat(document.getElementById("taxaEntrega").value) || 0
      : 0,
    pagamento: montarPagamentoSalvar(),

    // 🔥 ESSENCIAL PARA O PAINEL FUNCIONAR
    tipo_pedido: tipoPedido,

    status: "novo",
  };
}

/* =========================
   LIMPAR FORMULÁRIO
========================= */
function limparFormulario() {
  document.getElementById("nome").value = "";
  document.getElementById("endereco").value = "";
  document.getElementById("telefone").value = "";
  document.getElementById("pedido").value = "";
  document.getElementById("taxaEntrega").value = "";
  document.getElementById("valor").value = "";
  document.getElementById("pagamento").value = "DINHEIRO";
  document.getElementById("precisaTroco").value = "Não";
  document.getElementById("trocoPara").value = "";

  document.querySelector('input[name="tipoPedido"][value="entrega"]').checked =
    true;

  toggleTipoPedido();
  toggleTroco();
}

/* =========================
   SALVAR PEDIDO
========================= */
async function salvarPedido() {
  const msg = document.getElementById("msg");
  const btn = document.getElementById("btnSalvar");
  const dados = coletarDadosFormulario();

  msg.className = "msg";

  // validações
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
  msg.textContent = "Salvando pedido...";

  const { data, error } = await window.supabaseClient
    .from("pedidos")
    .insert([dados])
    .select()
    .single();

  if (error) {
    msg.textContent = "Erro ao salvar: " + error.message;
    msg.classList.add("erro");
    btn.disabled = false;
    return;
  }

  /* =========================
     IMPRESSÃO (SÓ ENTREGA)
  ========================= */
  if (dados.tipo_pedido === "entrega") {
    if (
      typeof gerarPDFPedido === "function" &&
      typeof imprimirPDF === "function"
    ) {
      const doc = gerarPDFPedido(data);
      imprimirPDF(doc);
    }

    msg.textContent = "Pedido salvo e enviado para impressão!";
  } else {
    msg.textContent = "Pedido de retirada salvo com sucesso!";
  }

  msg.classList.add("sucesso");

  limparFormulario();
  btn.disabled = false;
}

/* =========================
   CHAMAR ATENÇÃO
========================= */
let alertaChannel = null;
let alertaChannelPronto = false;

function iniciarCanalAlerta() {
  if (alertaChannel) return;

  alertaChannel = window.supabaseClient.channel("ilario-alerta");
  alertaChannel.subscribe(function (status) {
    alertaChannelPronto = status === "SUBSCRIBED";
  });
}

async function chamarAtencao() {
  const msg = document.getElementById("msg");
  const btn = document.getElementById("btnChamarAtencao");

  iniciarCanalAlerta();

  btn.disabled = true;
  msg.className = "msg";
  msg.textContent = "Enviando alerta...";

  if (!alertaChannelPronto) {
    await new Promise(function (resolve) {
      const intervalo = setInterval(function () {
        if (alertaChannelPronto) {
          clearInterval(intervalo);
          resolve();
        }
      }, 100);
      setTimeout(function () {
        clearInterval(intervalo);
        resolve();
      }, 3000);
    });
  }

  const messageInput = document.getElementById("mensagemAtencao");
  const message = messageInput ? messageInput.value.trim() : "";

  const resultado = await alertaChannel.send({
    type: "broadcast",
    event: "chamar_atencao",
    payload: { hora: new Date().toISOString(), message },
  });

  btn.disabled = false;

  if (resultado === "error" || resultado === "timed out") {
    msg.textContent = "Erro ao chamar atenção. Tente novamente.";
    msg.classList.add("erro");
    return;
  }

  msg.textContent = "Alerta enviado ao painel!";
  msg.classList.add("sucesso");
}

/* =========================
   INIT
========================= */
document.addEventListener("DOMContentLoaded", function () {
  document
    .querySelectorAll('input[name="tipoPedido"]')
    .forEach(function (radio) {
      radio.addEventListener("change", toggleTipoPedido);
    });

  document.getElementById("pagamento").addEventListener("change", toggleTroco);
  document
    .getElementById("precisaTroco")
    .addEventListener("change", toggleTrocoValor);
  document.getElementById("btnSalvar").addEventListener("click", salvarPedido);
  document
    .getElementById("btnChamarAtencao")
    .addEventListener("click", chamarAtencao);

  iniciarCanalAlerta();
  toggleTipoPedido();
  toggleTroco();
});
