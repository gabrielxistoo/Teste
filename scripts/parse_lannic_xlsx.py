#!/usr/bin/env python3
"""
Parser da planilha de POSIÇÃO DE ESTOQUE - LANNIC (CML).

Lê um arquivo .xlsx usando SOMENTE a biblioteca padrão (zipfile + xml), sem
dependências externas (nada de pandas/openpyxl), para rodar em qualquer sessão.

Uso:
    python3 parse_lannic_xlsx.py ARQUIVO.xlsx > saida.sql

Saída (stdout): um bloco SQL transacional pronto para rodar no Supabase
(execute_sql), que apaga a posição daquela data e reinsere todas as linhas —
tornando a importação idempotente (rodar de novo no mesmo dia não duplica).

A data da posição é extraída do título na célula A1 ("LANNIC DD-MM-YYYY").
"""
import sys
import os
import re
import json
import zipfile
import datetime as dt
from xml.etree import ElementTree as ET

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"

# Cabeçalhos esperados (ordem das colunas na planilha), da esquerda p/ direita.
COLS = [
    "depositante", "item", "descricao", "um", "categoria", "data_recebimento",
    "restricao", "endereco", "lote", "serie", "data_producao", "data_validade",
    "nf_entrada", "qtd_regulariz", "disponivel_exped",
]


def _col_to_idx(ref):
    """'B3' -> 1 (índice de coluna 0-based)."""
    letters = re.match(r"[A-Z]+", ref).group(0)
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def read_rows(path):
    """Retorna lista de linhas; cada linha é lista de strings (células)."""
    with zipfile.ZipFile(path) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in root.findall(f"{NS}si"):
                # junta todos os pedaços de texto (t) dentro do item
                shared.append("".join(t.text or "" for t in si.iter(f"{NS}t")))
        # descobre a primeira planilha
        sheet_name = "xl/worksheets/sheet1.xml"
        names = [n for n in z.namelist() if re.match(r"xl/worksheets/sheet\d+\.xml$", n)]
        if names:
            sheet_name = sorted(names)[0]
        root = ET.fromstring(z.read(sheet_name))
        rows = []
        for row in root.iter(f"{NS}row"):
            cells = {}
            maxc = -1
            for c in row.findall(f"{NS}c"):
                ref = c.get("r", "")
                idx = _col_to_idx(ref) if ref else len(cells)
                t = c.get("t")
                v = c.find(f"{NS}v")
                if t == "s":  # shared string
                    val = shared[int(v.text)] if v is not None else ""
                elif t == "inlineStr":
                    is_ = c.find(f"{NS}is")
                    val = "".join(x.text or "" for x in is_.iter(f"{NS}t")) if is_ is not None else ""
                else:
                    val = v.text if v is not None else ""
                cells[idx] = (val or "").strip()
                maxc = max(maxc, idx)
            rows.append([cells.get(i, "") for i in range(maxc + 1)])
        return rows


def parse_date_posicao(rows):
    """Extrai 'YYYY-MM-DD' do título 'LANNIC DD-MM-YYYY' na primeira célula."""
    for r in rows[:3]:
        for cell in r:
            m = re.search(r"(\d{2})-(\d{2})-(\d{4})", cell)
            if m:
                d, mo, y = m.groups()
                return f"{y}-{mo}-{d}"
    return None


def to_date(s):
    """'9/30/2027' (M/D/Y) -> date; '1/1/1900' e vazios -> None."""
    s = (s or "").strip()
    if not s:
        return None
    m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", s)
    if not m:
        return None
    mo, d, y = (int(x) for x in m.groups())
    if y <= 1900:  # placeholder de "sem data"
        return None
    try:
        return dt.date(y, mo, d).isoformat()
    except ValueError:
        return None


def to_ts(s):
    """'1/29/2026 15:48' (M/D/Y H:M) -> 'YYYY-MM-DD HH:MM:SS' ou None."""
    s = (s or "").strip()
    m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})\s+(\d{1,2}):(\d{2})", s)
    if not m:
        d = to_date(s)
        return f"{d} 00:00:00" if d else None
    mo, d, y, h, mi = (int(x) for x in m.groups())
    try:
        return dt.datetime(y, mo, d, h, mi).strftime("%Y-%m-%d %H:%M:%S")
    except ValueError:
        return None


def to_num(s):
    s = (s or "").strip().replace(",", ".")
    if not s:
        return None
    try:
        f = float(s)
        return int(f) if f.is_integer() else f
    except ValueError:
        return None


def sql_str(v):
    if v is None or v == "":
        return "NULL"
    return "'" + str(v).replace("'", "''") + "'"


def sql_num(v):
    return "NULL" if v is None else str(v)


def build_records(rows):
    data_posicao = parse_date_posicao(rows)
    # Acha a linha de cabeçalho (contém 'Item' e 'Descricao')
    header_idx = None
    for i, r in enumerate(rows):
        joined = ",".join(r).lower()
        if "item" in joined and "descricao" in joined and "dispon" in joined:
            header_idx = i
            break
    if header_idx is None:
        header_idx = 1  # fallback

    # Mapeia as colunas do cabeçalho para as chaves conhecidas, tolerante a
    # variações de acento/pontuação.
    def norm(x):
        x = x.lower()
        for a, b in [("á", "a"), ("ã", "a"), ("ç", "c"), ("ê", "e"), ("é", "e"), ("í", "i"), ("ó", "o")]:
            x = x.replace(a, b)
        return re.sub(r"[^a-z0-9]", "", x)

    header = rows[header_idx]
    keymap = {
        "depositante": "depositante", "item": "item", "descricao": "descricao",
        "um": "um", "catitem": "categoria", "datarecebimento": "data_recebimento",
        "restricao": "restricao", "endereco": "endereco", "lote": "lote",
        "serie": "serie", "dataproducao": "data_producao", "datavalidade": "data_validade",
        "nfentrserieseq": "nf_entrada", "qtdregulariz": "qtd_regulariz",
        "disponexped": "disponivel_exped",
    }
    col_key = {}
    for ci, h in enumerate(header):
        col_key[ci] = keymap.get(norm(h))

    records = []
    for r in rows[header_idx + 1:]:
        rec = {c: None for c in COLS}
        got = False
        for ci, val in enumerate(r):
            k = col_key.get(ci)
            if k:
                rec[k] = val
                if val:
                    got = True
        if not got or not (rec.get("item") or "").strip():
            continue
        records.append(rec)
    return data_posicao, records


def main():
    if len(sys.argv) < 2:
        sys.exit("uso: parse_lannic_xlsx.py ARQUIVO.xlsx [nome_arquivo_origem]")
    path = sys.argv[1]
    origem = sys.argv[2] if len(sys.argv) > 2 else os.path.basename(path)

    rows = read_rows(path)
    data_posicao, records = build_records(rows)
    if not data_posicao:
        sys.exit("ERRO: não consegui extrair a data da posição (título A1).")
    if not records:
        sys.exit("ERRO: nenhuma linha de estoque encontrada.")

    values = []
    for r in records:
        values.append(
            "(" + ",".join([
                sql_str(data_posicao),
                sql_str(r["depositante"]),
                sql_str(r["item"]),
                sql_str(r["descricao"]),
                sql_str(r["um"]),
                sql_str(r["categoria"]),
                sql_str(to_ts(r["data_recebimento"])),
                sql_str(r["restricao"]),
                sql_str(r["endereco"]),
                sql_str(r["lote"]),
                sql_str(r["serie"]),
                sql_str(to_date(r["data_producao"])),
                sql_str(to_date(r["data_validade"])),
                sql_str(r["nf_entrada"]),
                sql_num(to_num(r["qtd_regulariz"])),
                sql_num(to_num(r["disponivel_exped"])),
                sql_str(origem),
            ]) + ")"
        )

    cols = ("data_posicao,depositante,item,descricao,um,categoria,data_recebimento,"
            "restricao,endereco,lote,serie,data_producao,data_validade,nf_entrada,"
            "qtd_regulariz,disponivel_exped,arquivo_origem")

    print("BEGIN;")
    print(f"DELETE FROM public.estoque_cml WHERE data_posicao = '{data_posicao}';")
    print(f"INSERT INTO public.estoque_cml ({cols}) VALUES")
    print(",\n".join(values) + ";")
    print("COMMIT;")
    # Metadados no stderr para o orquestrador (não vão no SQL)
    print(json.dumps({"data_posicao": data_posicao, "linhas": len(records),
                      "arquivo": origem}), file=sys.stderr)


if __name__ == "__main__":
    main()
