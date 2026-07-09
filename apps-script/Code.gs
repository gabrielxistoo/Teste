/**
 * Sincronização diária do estoque LANNIC/CML -> Supabase (projeto BASE MERCOS).
 *
 * Roda dentro da sua conta Google (Apps Script), então tem acesso nativo ao anexo
 * do Gmail e escreve no Supabase via API REST — sem depender de Drive intermediário
 * nem de confirmação humana.
 *
 * Configuração: veja apps-script/SETUP.md. Em resumo:
 *  - Propriedades do script (Configurações do projeto > Propriedades do script):
 *      SUPABASE_URL          = https://copedienigaaibycpjic.supabase.co
 *      SUPABASE_SERVICE_KEY  = <service_role key do Supabase>
 *  - Serviço avançado "Drive" habilitado (para converter o .xlsx em planilha).
 *  - Gatilho de tempo: instalarGatilho() (dias úteis, 12h America/Sao_Paulo).
 */

var SUBJECT = 'POSIÇÃO DE ESTOQUE - LANNIC';
var TABELA = 'estoque_cml';
var TZ = 'America/Sao_Paulo';

// Colunas esperadas (mapeadas por nome de cabeçalho, tolerante a acento/pontuação).
var KEYMAP = {
  depositante: 'depositante', item: 'item', descricao: 'descricao', um: 'um',
  catitem: 'categoria', datarecebimento: 'data_recebimento', restricao: 'restricao',
  endereco: 'endereco', lote: 'lote', serie: 'serie', dataproducao: 'data_producao',
  datavalidade: 'data_validade', nfentrserieseq: 'nf_entrada',
  qtdregulariz: 'qtd_regulariz', disponexped: 'disponivel_exped'
};

/** Ponto de entrada — é isto que o gatilho diário chama. */
function syncEstoqueLannic() {
  var att = getLatestLannicAttachment_();
  if (!att) { Logger.log('Nenhum e-mail LANNIC com anexo .xlsx encontrado.'); return; }
  Logger.log('Arquivo mais recente: %s (posição %s)', att.filename, att.dataPosicao);

  // Frescor: avisa se o arquivo estiver com mais de 4 dias.
  var idadeDias = Math.floor((new Date() - parseDMY_(att.dataPosicao)) / 86400000);
  if (idadeDias > 4) {
    Logger.log('AVISO: a posição mais recente tem %s dias. O e-mail LANNIC pode ter parado de chegar.', idadeDias);
  }

  // Idempotência: se essa data já está na tabela, não faz nada.
  if (supabaseGetMaxData_() === att.dataPosicao) {
    Logger.log('Posição %s já importada. Nada a fazer.', att.dataPosicao);
    return;
  }

  var rows = xlsxToRows_(att.blob, att.filename);
  var records = buildRecords_(rows, att.dataPosicao, att.filename);
  if (!records.length) throw new Error('Nenhuma linha de estoque extraída de ' + att.filename);

  supabaseDelete_(att.dataPosicao);          // limpa a data (idempotente)
  var n = supabaseInsert_(records);          // insere em lotes
  Logger.log('OK: %s linhas gravadas para a posição %s.', n, att.dataPosicao);
}

/** Acha o anexo .xlsx do e-mail LANNIC mais recente. */
function getLatestLannicAttachment_() {
  var threads = GmailApp.search('subject:"' + SUBJECT + '" has:attachment', 0, 20);
  var best = null;
  threads.forEach(function (t) {
    t.getMessages().forEach(function (m) {
      var when = m.getDate();
      m.getAttachments().forEach(function (a) {
        var name = a.getName() || '';
        if (/\.xlsx$/i.test(name) && /LANNIC/i.test(name)) {
          if (!best || when > best.when) {
            best = { blob: a.copyBlob(), filename: name, when: when };
          }
        }
      });
    });
  });
  if (!best) return null;
  best.dataPosicao = extrairData_(best.filename) || Utilities.formatDate(best.when, TZ, 'yyyy-MM-dd');
  return best;
}

/** 'LANNIC 08-05-2026.xlsx' -> '2026-05-08'. */
function extrairData_(s) {
  var m = /(\d{2})-(\d{2})-(\d{4})/.exec(s || '');
  return m ? m[3] + '-' + m[2] + '-' + m[1] : null;
}

function parseDMY_(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }

/** Converte o .xlsx em planilha temporária e devolve a matriz de valores. */
function xlsxToRows_(blob, filename) {
  var file = Drive.Files.insert(
    { title: 'tmp_' + filename, mimeType: MimeType.GOOGLE_SHEETS }, blob, { convert: true });
  try {
    var sh = SpreadsheetApp.openById(file.id).getSheets()[0];
    return sh.getDataRange().getValues();
  } finally {
    Drive.Files.remove(file.id);             // apaga a planilha temporária
  }
}

/** Monta os registros a partir da matriz. */
function buildRecords_(rows, dataPosicao, filename) {
  var headerIdx = -1;
  for (var i = 0; i < rows.length; i++) {
    var joined = rows[i].join(',').toLowerCase();
    if (joined.indexOf('item') >= 0 && joined.indexOf('descricao') >= 0 && joined.indexOf('dispon') >= 0) {
      headerIdx = i; break;
    }
  }
  if (headerIdx < 0) headerIdx = 1;

  var colKey = {};
  rows[headerIdx].forEach(function (h, ci) { colKey[ci] = KEYMAP[normHeader_(h)]; });

  var out = [];
  for (var r = headerIdx + 1; r < rows.length; r++) {
    var rec = {}, got = false;
    rows[r].forEach(function (val, ci) {
      var k = colKey[ci];
      if (!k) return;
      var v;
      if (k === 'data_recebimento') v = toTsISO_(val);
      else if (k === 'data_producao' || k === 'data_validade') v = toDateISO_(val);
      else if (k === 'qtd_regulariz' || k === 'disponivel_exped') v = toNum_(val);
      else v = toStr_(val);
      rec[k] = v;
      if (v !== null && v !== '') got = true;
    });
    if (!got || !rec.item) continue;
    rec.data_posicao = dataPosicao;
    rec.arquivo_origem = filename;
    out.push(rec);
  }
  return out;
}

function normHeader_(x) {
  x = String(x).toLowerCase()
    .replace(/á|ã|â/g, 'a').replace(/ç/g, 'c').replace(/é|ê/g, 'e')
    .replace(/í/g, 'i').replace(/ó|õ|ô/g, 'o').replace(/ú/g, 'u');
  return x.replace(/[^a-z0-9]/g, '');
}

function toStr_(v) { v = (v === null || v === undefined) ? '' : String(v).trim(); return v === '' ? null : v; }

function toNum_(v) {
  if (v === '' || v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  var n = parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? null : n;
}

function toDateISO_(v) {
  if (v instanceof Date) return v.getFullYear() <= 1900 ? null : Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(v).trim());
  if (!m) return null;
  var y = +m[3]; if (y <= 1900) return null;
  return y + '-' + pad_(m[1]) + '-' + pad_(m[2]);
}

function toTsISO_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss');
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/.exec(String(v).trim());
  if (m) return m[3] + '-' + pad_(m[1]) + '-' + pad_(m[2]) + ' ' + pad_(m[4]) + ':' + m[5] + ':00';
  var d = toDateISO_(v);
  return d ? d + ' 00:00:00' : null;
}

function pad_(n) { n = String(n); return n.length < 2 ? '0' + n : n; }

/* ----------------------------- Supabase REST ----------------------------- */

function sbCfg_() {
  var p = PropertiesService.getScriptProperties();
  var url = p.getProperty('SUPABASE_URL'), key = p.getProperty('SUPABASE_SERVICE_KEY');
  if (!url || !key) throw new Error('Defina SUPABASE_URL e SUPABASE_SERVICE_KEY nas Propriedades do script.');
  return { url: url.replace(/\/$/, ''), key: key };
}

function sbHeaders_(extra) {
  var c = sbCfg_();
  var h = { 'apikey': c.key, 'Authorization': 'Bearer ' + c.key, 'Content-Type': 'application/json' };
  if (extra) for (var k in extra) h[k] = extra[k];
  return h;
}

function supabaseGetMaxData_() {
  var c = sbCfg_();
  var url = c.url + '/rest/v1/' + TABELA + '?select=data_posicao&order=data_posicao.desc&limit=1';
  var res = UrlFetchApp.fetch(url, { method: 'get', headers: sbHeaders_(), muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error('Supabase GET falhou: ' + res.getContentText());
  var arr = JSON.parse(res.getContentText());
  return arr.length ? arr[0].data_posicao : null;
}

function supabaseDelete_(dataPosicao) {
  var c = sbCfg_();
  var url = c.url + '/rest/v1/' + TABELA + '?data_posicao=eq.' + dataPosicao;
  var res = UrlFetchApp.fetch(url, {
    method: 'delete', headers: sbHeaders_({ 'Prefer': 'return=minimal' }), muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error('Supabase DELETE falhou: ' + res.getContentText());
}

function supabaseInsert_(records) {
  var c = sbCfg_(), url = c.url + '/rest/v1/' + TABELA, LOTE = 500, total = 0;
  for (var i = 0; i < records.length; i += LOTE) {
    var chunk = records.slice(i, i + LOTE);
    var res = UrlFetchApp.fetch(url, {
      method: 'post', headers: sbHeaders_({ 'Prefer': 'return=minimal' }),
      payload: JSON.stringify(chunk), muteHttpExceptions: true });
    if (res.getResponseCode() >= 300) throw new Error('Supabase INSERT falhou: ' + res.getContentText());
    total += chunk.length;
  }
  return total;
}

/* ------------------------------- Gatilho -------------------------------- */

/** Rode UMA vez para criar o gatilho diário (dias úteis, 12h America/Sao_Paulo). */
function instalarGatilho() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'syncEstoqueLannic') ScriptApp.deleteTrigger(t);
  });
  var dias = [ScriptApp.WeekDay.MONDAY, ScriptApp.WeekDay.TUESDAY, ScriptApp.WeekDay.WEDNESDAY,
              ScriptApp.WeekDay.THURSDAY, ScriptApp.WeekDay.FRIDAY];
  dias.forEach(function (d) {
    ScriptApp.newTrigger('syncEstoqueLannic').timeBased().onWeekDay(d).atHour(12).inTimezone(TZ).create();
  });
  Logger.log('Gatilho instalado: dias úteis às 12h (%s).', TZ);
}
