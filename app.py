# app.py
import re
import json
import logging
import os
import requests
import duckdb
import pandas as pd
from flask import Flask, request, jsonify, render_template

# Configurar logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

app = Flask(__name__)

# ------------------------------------------------------------
# 1. Configurações (com suporte a variáveis de ambiente)
# ------------------------------------------------------------
ARQUIVO_PARQUET = os.getenv("ARQUIVO_PARQUET", "dados.parquet")
LLM_URL = os.getenv("LLM_URL", "http://127.0.0.1:1234/v1/chat/completions")
LLM_MODEL = os.getenv("LLM_MODEL", "google/gemma-3n-e4b")
LLM_TIMEOUT = int(os.getenv("LLM_TIMEOUT", "30"))
MAX_TOKENS = int(os.getenv("MAX_TOKENS", "4096"))

# Carregar dados (executa apenas uma vez)
try:
    logger.info(f"Carregando dados de {ARQUIVO_PARQUET}...")
    df = pd.read_parquet(ARQUIVO_PARQUET)
    logger.info(f"Dados carregados: {len(df)} registros, {len(df.columns)} colunas")
except Exception as e:
    logger.error(f"Erro ao carregar arquivo Parquet: {e}")
    raise

con = duckdb.connect(database=':memory:')
con.register('tabela', df)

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
    """Gera SQL a partir de uma pergunta em linguagem natural usando LLM."""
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
        "max_tokens":MAX_TOKENS,
        "stream":False
    }

    try:
        logger.info(f"Enviando pergunta para LLM: {pergunta[:50]}...")
        r = requests.post(LLM_URL, json=payload, timeout=LLM_TIMEOUT)
        r.raise_for_status()
        
        response_data = r.json()
        if "choices" not in response_data or not response_data["choices"]:
            logger.error("Resposta do LLM sem 'choices'")
            return None
            
        txt = response_data["choices"][0]["message"]["content"]
        sql = extrair_primeiro_select(txt)
        
        if not sql:
            # fallback limpeza extra
            txt = re.sub(r'```sql|```', '', txt).strip()
            if txt.upper().startswith("SELECT"):
                if not txt.endswith(";"): 
                    txt += ";"
                sql = txt
        
        if sql:
            logger.info(f"SQL gerado: {sql[:100]}...")
        else:
            logger.warning("Não foi possível extrair SQL da resposta do LLM")
            
        return sql
    except requests.exceptions.Timeout:
        logger.error(f"Timeout ao conectar com LLM (>{LLM_TIMEOUT}s)")
        return None
    except requests.exceptions.ConnectionError:
        logger.error(f"Erro de conexão com LLM em {LLM_URL}")
        return None
    except requests.exceptions.HTTPError as e:
        logger.error(f"Erro HTTP do LLM: {e}")
        return None
    except Exception as e:
        logger.error(f"Erro inesperado no LLM: {e}", exc_info=True)
        return None

def validar_sql(sql):
    """Valida se o SQL é seguro (apenas SELECT)."""
    sql_upper = sql.upper().strip()
    # Remove comentários para validação
    sql_clean = re.sub(r'--.*?$', '', sql_upper, flags=re.MULTILINE)
    sql_clean = re.sub(r'/\*.*?\*/', '', sql_clean, flags=re.DOTALL)
    
    # Verifica se começa com SELECT
    if not sql_clean.startswith("SELECT"):
        return False, "Apenas queries SELECT são permitidas"
    
    # Verifica comandos perigosos
    comandos_perigosos = ["DROP", "DELETE", "INSERT", "UPDATE", "ALTER", "CREATE", "TRUNCATE"]
    for cmd in comandos_perigosos:
        if cmd in sql_clean:
            return False, f"Comando '{cmd}' não é permitido"
    
    return True, None

def executar_sql(sql):
    """Executa SQL e retorna resultados em formato JSON."""
    try:
        # Validação de segurança
        is_valid, error_msg = validar_sql(sql)
        if not is_valid:
            logger.warning(f"SQL rejeitado por validação: {error_msg}")
            return {"error": error_msg}
        
        logger.info(f"Executando SQL: {sql[:100]}...")
        df_res = con.execute(sql).fetchdf()
        
        # Converte para JSON de forma amigável (lista de dicionários)
        resultado = df_res.to_dict(orient="records")
        logger.info(f"SQL executado com sucesso: {len(resultado)} registros retornados")
        return resultado
    except duckdb.Error as e:
        logger.error(f"Erro DuckDB ao executar SQL: {e}")
        return {"error": f"Erro SQL: {str(e)}"}
    except Exception as e:
        logger.error(f"Erro inesperado ao executar SQL: {e}", exc_info=True)
        return {"error": f"Erro ao executar consulta: {str(e)}"}

# ------------------------------------------------------------
# 3. Endpoints
# ------------------------------------------------------------

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/ask", methods=["POST"])
def ask():
    """Endpoint principal para processar perguntas em linguagem natural."""
    try:
        data = request.get_json()
        if not data:
            return jsonify({"error": "Dados JSON inválidos"}), 400
        
        pergunta = data.get("pergunta", "").strip()
        if not pergunta:
            return jsonify({"error": "Pergunta vazia"}), 400
        
        if len(pergunta) > 1000:
            return jsonify({"error": "Pergunta muito longa (máximo 1000 caracteres)"}), 400

        logger.info(f"Processando pergunta: {pergunta[:100]}...")
        
        sql = gerar_sql(pergunta)
        if not sql:
            return jsonify({
                "error": "Não foi possível gerar SQL. Verifique se o servidor LLM está rodando."
            }), 500

        resultado = executar_sql(sql)
        if isinstance(resultado, dict) and "error" in resultado:
            return jsonify({"error": resultado["error"]}), 500

        return jsonify({
            "sql": sql,
            "result": resultado
        })
    except Exception as e:
        logger.error(f"Erro no endpoint /api/ask: {e}", exc_info=True)
        return jsonify({"error": "Erro interno do servidor"}), 500

@app.route("/api/health", methods=["GET"])
def health():
    """Endpoint de health check."""
    try:
        # Testa conexão com DuckDB
        con.execute("SELECT 1")
        return jsonify({
            "status": "healthy",
            "llm_url": LLM_URL,
            "llm_model": LLM_MODEL,
            "registros": len(df)
        }), 200
    except Exception as e:
        logger.error(f"Health check falhou: {e}")
        return jsonify({"status": "unhealthy", "error": str(e)}), 500

# ------------------------------------------------------------
# 4. Inicialização
# ------------------------------------------------------------
if __name__ == "__main__":
    debug_mode = os.getenv("FLASK_DEBUG", "True").lower() == "true"
    port = int(os.getenv("FLASK_PORT", "5000"))
    host = os.getenv("FLASK_HOST", "127.0.0.1")
    
    logger.info(f"Iniciando servidor Flask em {host}:{port} (debug={debug_mode})")
    app.run(debug=debug_mode, host=host, port=port)
