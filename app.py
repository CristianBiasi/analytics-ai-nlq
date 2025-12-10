# app.py
import re, json, requests
import duckdb, pandas as pd

from flask import Flask, request, jsonify, render_template

app = Flask(__name__)

# ------------------------------------------------------------
# 1. Carregar dados (executa apenas uma vez)
# ------------------------------------------------------------
ARQUIVO_PARQUET = "dados.parquet"
df = pd.read_parquet(ARQUIVO_PARQUET)

con = duckdb.connect(database=':memory:')
con.register('tabela', df)

LLM_URL = "http://127.0.0.1:1234/v1/chat/completions"
LLM_MODEL = "google/gemma-3n-e4b"

# ------------------------------------------------------------
# 2. Funções auxiliares (mesma lógica do seu script)
# ------------------------------------------------------------

def extrair_primeiro_select(texto):
    texto = re.sub(r'<think>.*?</think>', '', texto, flags=re.DOTALL)
    padrao = r"(SELECT\s+.*?;)"
    match = re.search(padrao, texto, re.IGNORECASE | re.DOTALL)
    if match:
        sql = match.group(1).strip()
        return re.sub(r'\s+', ' ', sql)
    return None

def gerar_sql(pergunta):
    colunas_info = """
Colunas disponíveis na tabela:
- cliente: nome do cliente
- vendedor: nome do vendedor  
- unidade: unidade de negócio
- mes: mês/ano da venda (formato YYYY-MM)
- produto: nome do produto
- status: status do pedido (Entregue, Aprovado, etc)
- marca: marca do produto
- tipo_pagamento: forma de pagamento
- tipo_frete: tipo de frete
- prazo: prazo de entrega
- valor_total: valor total da venda (numérico)
"""
    prompt = f"""
CONVERTA A PERGUNTA PARA SQL DUCKDB.

TABELA: tabela
{colunas_info}

REGRAS ESTRITAS:
1. Responda APENAS com o código SQL
2. SEM explicações, SEM <think>, SEM markdown
3. SEM texto adicional antes ou depois
4. Use apenas SELECT, FROM, WHERE, GROUP BY, ORDER BY, LIMIT
5. Use ponto e vírgula no final
6. Nunca use acentos graves (`) em nomes de colunas
7. Use aspas duplas apenas se necessário para nomes com espaços

PERGUNTA: {pergunta}

SQL:
"""
    payload = {
        "model": LLM_MODEL,
        "messages": [
            {"role":"system","content":"Você é um assistente que converte perguntas em português para SQL DuckDB. Sua resposta deve conter APENAS o código SQL, sem nenhum texto adicional, sem <think>, sem explicações."},
            {"role":"user","content":prompt}
        ],
        "temperature":0.0,
        "max_tokens":4096,
        "stream":False
    }

    try:
        r = requests.post(LLM_URL, json=payload, timeout=30)
        r.raise_for_status()
        txt = r.json()["choices"][0]["message"]["content"]
        sql = extrair_primeiro_select(txt)
        if not sql:
            # fallback limpeza extra
            txt = re.sub(r'```sql|```', '', txt).strip()
            if txt.upper().startswith("SELECT"):
                if not txt.endswith(";"): txt += ";"
                sql = txt
        return sql
    except Exception as e:
        print("Erro no LLM:", e)
        return None

def executar_sql(sql):
    try:
        df_res = con.execute(sql).fetchdf()
        # Converte para JSON de forma amigável (lista de dicionários)
        return df_res.to_dict(orient="records")
    except Exception as e:
        print("Erro ao executar SQL:", e)
        return {"error": str(e)}

# ------------------------------------------------------------
# 3. Endpoints
# ------------------------------------------------------------

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/ask", methods=["POST"])
def ask():
    data = request.get_json()
    pergunta = data.get("pergunta")
    if not pergunta:
        return jsonify({"error":"Pergunta vazia"}), 400

    sql = gerar_sql(pergunta)
    if not sql:
        return jsonify({"error":"Não foi possível gerar SQL"}), 500

    resultado = executar_sql(sql)
    if isinstance(resultado, dict) and "error" in resultado:
        return jsonify({"error":resultado["error"]}), 500

    return jsonify({
        "sql": sql,
        "result": resultado
    })

# ------------------------------------------------------------
if __name__ == "__main__":
    app.run(debug=True)
