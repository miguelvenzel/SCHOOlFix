/* relatorios.js — Gráficos e KPIs (Chart.js) a partir de /api/chamados/estatisticas.
   As cores são lidas das variáveis CSS para funcionar no tema claro e escuro. */

let chartPrioridade = null;
let chartCategoria = null;
let statsCache = null;
let ultimaConsulta = 0;

document.addEventListener("DOMContentLoaded", () => {
  carregarRelatorios();
  document.getElementById("filtro-tipo-relatorio").addEventListener("change", carregarRelatorios);
  document.getElementById("btn-exportar").addEventListener("click", exportarRelatorio);
});
document.addEventListener("temaAlterado", () => statsCache && desenharGraficos(statsCache));

function consultaTipoRelatorio() {
  const tipo = document.getElementById("filtro-tipo-relatorio").value;
  return tipo ? `?${new URLSearchParams({ tipo })}` : "";
}

async function carregarRelatorios() {
  const consulta = ++ultimaConsulta;
  const exportar = document.getElementById("btn-exportar");
  exportar.disabled = true;
  try {
    const stats = await apiFetch("/api/chamados/estatisticas" + consultaTipoRelatorio());
    if (consulta !== ultimaConsulta) return;
    statsCache = stats;
    preencherCards(statsCache);
    desenharGraficos(statsCache);
    exportar.disabled = false;
  } catch (e) {
    if (consulta === ultimaConsulta) toast(e.message, "erro");
  }
}

function preencherCards(s) {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set("kpi-total-donut", s.total);
  set("rotulo-total-donut", s.total === 1 ? "ocorrência" : "ocorrências");
  set("stat-total", s.total);
  set("stat-reclamacoes", s.por_tipo.reclamacao);
  set("stat-sugestoes", s.por_tipo.sugestao);
  set("stat-taxa", `${s.taxa_resolucao}%`);
  set("stat-taxa-nota", `${s.por_status.resolvido} de ${s.total} resolvidos`);
  set("stat-categoria", s.categoria_mais_frequente || "—");
  const qtdCat = s.categoria_mais_frequente ? s.por_categoria[s.categoria_mais_frequente] : 0;
  set("stat-categoria-nota", qtdCat ? `${qtdCat} ocorrências nesta categoria` : "");
  set("stat-urgentes", s.urgentes_abertos);
}

function coresTema() {
  const css = getComputedStyle(document.documentElement);
  const v = (n) => css.getPropertyValue(n).trim();
  return {
    texto: v("--text-secondary"), grade: v("--border"), fundo: v("--bg-card"),
    paleta: [v("--success"), v("--warning"), v("--danger"), "#8b5cf6", v("--info"), v("--primary"), "#ec4899", "#06b6d4"],
  };
}

function desenharGraficos(s) {
  if (typeof Chart === "undefined") return;
  const cor = coresTema();
  const fonte = { family: "Inter", size: 12 };

  // --- Donut de prioridades ---
  const cvP = document.getElementById("chartPrioridade");
  if (chartPrioridade) chartPrioridade.destroy();
  chartPrioridade = new Chart(cvP, {
    type: "doughnut",
    data: {
      labels: ["Baixa", "Média", "Alta", "Urgente"],
      datasets: [{
        data: [s.por_prioridade.baixa, s.por_prioridade.media, s.por_prioridade.alta, s.por_prioridade.urgente],
        backgroundColor: [cor.paleta[0], cor.paleta[1], cor.paleta[2], cor.paleta[3]],
        borderColor: cor.fundo, borderWidth: 2,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: "72%",
      plugins: { legend: { position: "bottom", labels: { color: cor.texto, padding: 14, font: fonte } } },
    },
  });

  // --- Barras por categoria ---
  const cvC = document.getElementById("chartCategoria");
  if (chartCategoria) chartCategoria.destroy();
  const labels = Object.keys(s.por_categoria);
  chartCategoria = new Chart(cvC, {
    type: "bar",
    data: {
      labels: labels.length ? labels : ["Sem dados"],
      datasets: [{
        label: "Quantidade",
        data: labels.length ? Object.values(s.por_categoria) : [0],
        backgroundColor: labels.map((_, i) => cor.paleta[(i + 4) % cor.paleta.length]),
        borderRadius: 6, maxBarThickness: 38,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { color: cor.texto, font: fonte } },
        y: { beginAtZero: true, ticks: { stepSize: 1, color: cor.texto, font: fonte }, grid: { color: cor.grade } },
      },
    },
  });
}

// Exportar: usa o "Formato de exportação" de Configurações (csv = baixa planilha; pdf = imprimir)
async function exportarRelatorio() {
  if (obterPreferencias().formato_exportacao === "pdf") { window.print(); return; }
  try {
    const chamados = await apiFetch("/api/chamados" + consultaTipoRelatorio());
    const cols = ["protocolo", "titulo", "tipo", "categoria", "area", "prioridade", "status", "autor_nome", "criado_em"];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const linhas = [cols.join(";"), ...chamados.map((c) => [
      c.protocolo, c.titulo, c.tipo === "sugestao" ? "Sugestão" : "Reclamação",
      c.categoria, c.area, ROTULO_PRIORIDADE[c.prioridade], ROTULO_STATUS[c.status],
      c.autor_nome, formatarData(c.criado_em, true),
    ].map(esc).join(";"))];
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob(["\ufeff" + linhas.join("\r\n")], { type: "text/csv;charset=utf-8" })), download: `schoolfix-chamados-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.appendChild(a); a.click(); a.remove();
    toast(`${chamados.length} chamados exportados em CSV.`, "sucesso");
  } catch (e) { toast(e.message, "erro"); }
}
