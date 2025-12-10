document.getElementById('send').addEventListener('click', async () => {
    const question = document.getElementById('question').value.trim();
    if (!question) {
        showNotification('Digite uma pergunta para continuar!', 'error');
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

        // Exibe o SQL gerado
        displaySQL(data.sql);
        
        // Monta tabela de resultados
        displayResults(data.result);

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