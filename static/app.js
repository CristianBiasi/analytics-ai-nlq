// Histórico de consultas
let consultasHistorico = JSON.parse(localStorage.getItem('consultasHistorico') || '[]');

document.getElementById('send').addEventListener('click', async () => {
    const question = document.getElementById('question').value.trim();
    if (!question) {
        showNotification('Digite uma pergunta para continuar!', 'error');
        return;
    }

    if (question.length > 1000) {
        showNotification('Pergunta muito longa (máximo 1000 caracteres)', 'error');
        return;
    }

    // Reset previous output
    hideElement('sql-section');
    hideElement('results-section');
    showLoading(true);

    try {
        const resp = await fetch('/api/ask', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({pergunta: question})
        });

        if (!resp.ok) {
            const errorData = await resp.json();
            throw new Error(errorData.error || 'Erro na requisição');
        }

        const data = await resp.json();

        // Salva no histórico
        const consulta = {
            pergunta: question,
            sql: data.sql,
            resultado: data.result,
            timestamp: new Date().toISOString()
        };
        consultasHistorico.unshift(consulta);
        // Mantém apenas as últimas 10 consultas
        if (consultasHistorico.length > 10) {
            consultasHistorico = consultasHistorico.slice(0, 10);
        }
        localStorage.setItem('consultasHistorico', JSON.stringify(consultasHistorico));
        atualizarHistoricoUI();

        // Exibe o SQL gerado
        displaySQL(data.sql);
        
        // Monta tabela de resultados
        displayResults(data.result);

        // Scroll suave para os resultados
        setTimeout(() => {
            document.getElementById('sql-section').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 100);

        showNotification('Consulta executada com sucesso!', 'success');

    } catch (e) {
        console.error('Erro:', e);
        showNotification('Erro: ' + e.message, 'error');
    } finally {
        showLoading(false);
    }
});

// Copy SQL functionality
document.getElementById('copy-sql').addEventListener('click', () => {
    const sqlOutput = document.getElementById('sql-output');
    const sqlText = sqlOutput.textContent;
    
    navigator.clipboard.writeText(sqlText).then(() => {
        const copyBtn = document.getElementById('copy-sql');
        const originalHtml = copyBtn.innerHTML;
        
        copyBtn.innerHTML = '<i class="fas fa-check"></i>';
        copyBtn.style.background = '#10b981';
        copyBtn.style.borderColor = '#10b981';
        copyBtn.style.color = 'white';
        
        setTimeout(() => {
            copyBtn.innerHTML = originalHtml;
            copyBtn.style.background = '';
            copyBtn.style.borderColor = '';
            copyBtn.style.color = '';
        }, 2000);
    });
});

// Enter key support for textarea
document.getElementById('question').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        document.getElementById('send').click();
    }
});

// Limpar histórico
const clearHistoricoBtn = document.getElementById('clear-historico');
if (clearHistoricoBtn) {
    clearHistoricoBtn.addEventListener('click', () => {
        if (confirm('Deseja realmente limpar o histórico de consultas?')) {
            consultasHistorico = [];
            localStorage.removeItem('consultasHistorico');
            atualizarHistoricoUI();
            showNotification('Histórico limpo com sucesso!', 'success');
        }
    });
}

// Inicializar histórico ao carregar
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        atualizarHistoricoUI();
    });
} else {
    atualizarHistoricoUI();
}

// Display Functions
function displaySQL(sql) {
    const sqlSection = document.getElementById('sql-section');
    const sqlOutput = document.getElementById('sql-output');
    
    sqlOutput.textContent = sql;
    sqlSection.classList.remove('hidden');
}

function displayResults(result) {
    const resultsSection = document.getElementById('results-section');
    const resultsCount = document.getElementById('results-count');
    const tbl = document.getElementById('result-table');
    
    // Remove botões de exportação anteriores se existirem
    const existingExport = document.getElementById('export-buttons');
    if (existingExport) {
        existingExport.remove();
    }
    
    if (!result || result.length === 0) {
        tbl.innerHTML = '<tr><td colspan="100" style="text-align: center; padding: 40px; color: var(--text-secondary);">Nenhum dado encontrado para esta consulta</td></tr>';
        resultsCount.textContent = '0 registros';
    } else {
        // Cabeçalho
        const headers = Object.keys(result[0]);
        let thead = '<tr>' + headers.map(h => `<th>${formatHeader(h)}</th>`).join('') + '</tr>';

        // Linhas - COM FORMATAÇÃO DE NÚMEROS
        const rows = result.map(row => {
            return '<tr>' + headers.map(h => {
                let value = row[h];
                
                // Formata números (inteiros e decimais grandes)
                if (typeof value === 'number') {
                    // Se for um número decimal grande, formata com separadores
                    if (value % 1 !== 0 || value > 1000) {
                        value = value.toLocaleString('pt-BR', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2
                        });
                    } else {
                        value = value.toLocaleString('pt-BR');
                    }
                }
                
                // Trata valores nulos ou undefined
                if (value === null || value === undefined) {
                    value = '<span style="color: var(--text-secondary); font-style: italic;">—</span>';
                }
                
                return `<td>${value}</td>`;
            }).join('') + '</tr>';
        }).join('');

        tbl.innerHTML = thead + rows;
        resultsCount.textContent = `${result.length} registro${result.length !== 1 ? 's' : ''}`;
        
        // Adiciona botões de exportação
        const exportButtons = document.createElement('div');
        exportButtons.id = 'export-buttons';
        exportButtons.className = 'export-buttons';
        exportButtons.innerHTML = `
            <button id="export-csv" class="export-btn" title="Exportar como CSV">
                <i class="fas fa-file-csv"></i> CSV
            </button>
            <button id="export-json" class="export-btn" title="Exportar como JSON">
                <i class="fas fa-file-code"></i> JSON
            </button>
        `;
        resultsSection.querySelector('.results-card').appendChild(exportButtons);
        
        // Event listeners para exportação
        document.getElementById('export-csv').addEventListener('click', () => exportarCSV(result, headers));
        document.getElementById('export-json').addEventListener('click', () => exportarJSON(result));
    }
    
    resultsSection.classList.remove('hidden');
}

// Helper Functions
function formatHeader(header) {
    return header
        .split('_')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

function showLoading(show) {
    const loading = document.getElementById('loading');
    if (show) {
        loading.classList.remove('hidden');
    } else {
        loading.classList.add('hidden');
    }
}

function hideElement(elementId) {
    const element = typeof elementId === 'string' ? document.getElementById(elementId) : elementId;
    if (element) {
        element.classList.add('hidden');
    }
}

function showNotification(message, type = 'info') {
    // Remove existing notifications
    const existingNotifications = document.querySelectorAll('.notification');
    existingNotifications.forEach(notif => notif.remove());

    // Create new notification
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.innerHTML = `
        <div class="notification-content">
            <i class="fas fa-${getNotificationIcon(type)}"></i>
            <span>${message}</span>
        </div>
    `;

    // Add styles
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${getNotificationColor(type)};
        color: white;
        padding: 16px 20px;
        border-radius: 8px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        z-index: 1001;
        animation: slideInRight 0.3s ease;
        max-width: 400px;
    `;

    document.body.appendChild(notification);

    // Auto remove after 5 seconds
    setTimeout(() => {
        notification.style.animation = 'slideOutRight 0.3s ease';
        setTimeout(() => notification.remove(), 300);
    }, 5000);
}

function getNotificationIcon(type) {
    const icons = {
        success: 'check-circle',
        error: 'exclamation-circle',
        info: 'info-circle'
    };
    return icons[type] || 'info-circle';
}

function getNotificationColor(type) {
    const colors = {
        success: '#10b981',
        error: '#ef4444',
        info: '#3b82f6'
    };
    return colors[type] || '#3b82f6';
}

// Funções de exportação
function exportarCSV(dados, headers) {
    if (!dados || dados.length === 0) {
        showNotification('Nenhum dado para exportar', 'error');
        return;
    }
    
    // Cabeçalho CSV
    const csvHeaders = headers.map(h => formatHeader(h)).join(',');
    
    // Linhas CSV
    const csvRows = dados.map(row => {
        return headers.map(h => {
            let value = row[h];
            if (value === null || value === undefined) {
                value = '';
            } else if (typeof value === 'string' && (value.includes(',') || value.includes('"'))) {
                value = `"${value.replace(/"/g, '""')}"`;
            }
            return value;
        }).join(',');
    });
    
    const csvContent = [csvHeaders, ...csvRows].join('\n');
    const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `consulta_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showNotification('Arquivo CSV exportado com sucesso!', 'success');
}

function exportarJSON(dados) {
    if (!dados || dados.length === 0) {
        showNotification('Nenhum dado para exportar', 'error');
        return;
    }
    
    const jsonContent = JSON.stringify(dados, null, 2);
    const blob = new Blob([jsonContent], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `consulta_${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showNotification('Arquivo JSON exportado com sucesso!', 'success');
}

// Função para atualizar UI do histórico
function atualizarHistoricoUI() {
    const historicoSection = document.getElementById('historico-section');
    const historicoList = document.getElementById('historico-list');
    
    if (!historicoSection || !historicoList) return;
    
    if (consultasHistorico.length === 0) {
        historicoSection.classList.add('hidden');
        return;
    }
    
    historicoSection.classList.remove('hidden');
    historicoList.innerHTML = consultasHistorico.slice(0, 5).map((consulta, idx) => {
        const date = new Date(consulta.timestamp);
        const perguntaEscapada = consulta.pergunta.replace(/</g, '&lt;').replace(/>/g, '&gt;');
        return `
            <div class="historico-item" data-index="${idx}">
                <div class="historico-pergunta">${perguntaEscapada.substring(0, 60)}${perguntaEscapada.length > 60 ? '...' : ''}</div>
                <div class="historico-meta">
                    <span>${date.toLocaleString('pt-BR')}</span>
                    <span>${consulta.resultado?.length || 0} registros</span>
                </div>
            </div>
        `;
    }).join('');
    
    // Event listeners para itens do histórico
    historicoList.querySelectorAll('.historico-item').forEach(item => {
        item.addEventListener('click', () => {
            const idx = parseInt(item.dataset.index);
            const consulta = consultasHistorico[idx];
            if (consulta) {
                document.getElementById('question').value = consulta.pergunta;
                displaySQL(consulta.sql);
                displayResults(consulta.resultado);
                showNotification('Consulta do histórico carregada!', 'info');
            }
        });
    });
}

// Add CSS animations for notifications
const style = document.createElement('style');
style.textContent = `
    @keyframes slideInRight {
        from {
            transform: translateX(100%);
            opacity: 0;
        }
        to {
            transform: translateX(0);
            opacity: 1;
        }
    }
    
    @keyframes slideOutRight {
        from {
            transform: translateX(0);
            opacity: 1;
        }
        to {
            transform: translateX(100%);
            opacity: 0;
        }
    }
    
    .notification-content {
        display: flex;
        align-items: center;
        gap: 8px;
    }
`;
document.head.appendChild(style);