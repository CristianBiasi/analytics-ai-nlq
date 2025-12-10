# Analytics AI – Consulta Inteligente com SQL

Analytics AI é uma aplicação que converte perguntas em linguagem natural para SQL DuckDB utilizando um modelo LLM local. O sistema carrega dados de um arquivo Parquet, gera queries SQL automaticamente e exibe resultados em uma interface web moderna.

---

## 🚀 Tecnologias Utilizadas

- **Python + Flask** (backend)
- **DuckDB** para processamento de dados em memória
- **Pandas** para carregamento do Parquet
- **Modelo LLM local** via API (`/v1/chat/completions`)
- **HTML + CSS + JS** no frontend
- **Requests** para comunicação com o modelo

---

## 🧠 Como funciona

1. O sistema carrega o arquivo `dados.parquet` na memória.  
2. O usuário faz uma pergunta em linguagem natural.  
3. O backend envia a pergunta ao modelo LLM para gerar um **SQL DuckDB válido**.  
4. A query é executada e o resultado retornado em JSON.  
5. A interface exibe:
   - O SQL gerado  
   - A tabela com os resultados

---

## 📁 Estrutura do Projeto

/
├── app.py
├── dados.parquet
├── templates/
│ └── index.html
├── static/
│ ├── style.css
│ └── app.js
└── README.md


---

## ⚙️ Como rodar

### 1. Criar venv (opcional)
```sh
python -m venv .venv
source .venv/bin/activate  # Linux/Mac
.venv\Scripts\activate     # Windows

2. Instalar dependências
pip install flask duckdb pandas requests

3. Iniciar o servidor
python app.py


A aplicação ficará disponível em:
http://127.0.0.1:5000

🧩 Configuração do modelo LLM

O backend se comunica com um endpoint local:

http://127.0.0.1:1234/v1/chat/completions


Certifique-se de que o servidor LLM esteja rodando e usando o modelo:

google/gemma-3n-e4b

📝 Exemplo de pergunta

"Quais foram os 5 produtos mais vendidos no último trimestre?"

O sistema retorna algo como:

SELECT produto, COUNT(*) AS total
FROM tabela
WHERE mes >= '2024-10'
GROUP BY produto
ORDER BY total DESC
LIMIT 5;

📜 Licença

MIT License – fique à vontade para usar e modificar.

👨‍💻 Autor

Desenvolvido por Cristian Biasi.