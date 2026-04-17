// Variables globales
let processedFiles = {
    CESD: [],
    CSD: [],
    DSD: []
};

// UI Elements
const pdfInput = document.getElementById('pdf-input');
const fileCountLabel = document.getElementById('file-count-label');
const processBtn = document.getElementById('process-btn');
const loader = document.getElementById('loader');
const loaderText = document.getElementById('loader-text');
const resultsPanel = document.getElementById('results-panel');
const exportBtn = document.getElementById('export-btn');
const statusMessage = document.getElementById('status-message');
const summaryText = document.getElementById('summary-text');

// Expresión Regular para buscar resoluciones
// Busca variaciones como "RESOLUCIÓN No 1116-2026/CESD-INDECOPI", "RESOLUCION N° 123-2023/CSD-INDECOPI", y diferentes guiones
const regexResolucion = /RESOLUCI[OÓ0]N\s*(?:N[o0O°ºro]*\.?\s*)?(\d+)\s*[-–—_]\s*(\d{4})\s*[\/\|\\]\s*(CESD|CSD|DSD)\s*[-–—_]\s*INDECOPI/i;

// Set up pdf.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';

let selectedFiles = [];

// Event Listeners
pdfInput.addEventListener('change', (e) => {
    const files = Array.from(e.target.files);
    
    // Primero filtramos todos los que sean PDF, ya sea por MIME type o por extensión (por si Windows falla)
    const allPdfs = files.filter(f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    
    // Luego filtramos los que contienen "signed"
    selectedFiles = allPdfs.filter(f => f.name.toLowerCase().includes('signed'));
    
    if (selectedFiles.length > 0) {
        fileCountLabel.textContent = `${selectedFiles.length} archivos válidos seleccionados (contienen "signed").`;
        fileCountLabel.style.color = 'var(--success)';
        processBtn.disabled = false;
    } else {
        if (allPdfs.length > 0) {
            fileCountLabel.textContent = `Se detectaron ${allPdfs.length} PDF(s), pero el nombre no contiene la palabra "signed" (requerido).`;
        } else {
            fileCountLabel.textContent = 'Ningún archivo válido encontrado. Asegúrate de añadir PDFs con "signed" en el nombre.';
        }
        fileCountLabel.style.color = 'var(--danger)';
        processBtn.disabled = true;
    }
});

processBtn.addEventListener('click', processFiles);
exportBtn.addEventListener('click', exportFiles);

function showMessage(text, type) {
    statusMessage.textContent = text;
    statusMessage.className = `status-message show ${type}`;
    setTimeout(() => {
        statusMessage.className = 'status-message';
    }, 5000);
}

async function extractTextFromPDF(file) {
    return new Promise(async (resolve, reject) => {
        try {
            const arrayBuffer = await file.arrayBuffer();
            const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
            const pdfDocument = await loadingTask.promise;
            
            // Generalmente, el encabezado está en la primera o primera y segunda página
            const maxPages = Math.min(pdfDocument.numPages, 2);
            let fullText = '';
            
            for (let i = 1; i <= maxPages; i++) {
                const page = await pdfDocument.getPage(i);
                const textContent = await page.getTextContent();
                const pageText = textContent.items.map(item => item.str).join(' ');
                fullText += pageText + ' ';
            }
            resolve(fullText);
        } catch (error) {
            console.error(`Error procesando ${file.name}:`, error);
            resolve(''); // Retornamos vacío si falla para no romper el ciclo
        }
    });
}

async function processFiles() {
    processBtn.disabled = true;
    loader.classList.remove('hidden');
    resultsPanel.classList.add('hidden');
    
    // Reiniciar datos
    processedFiles = { CESD: [], CSD: [], DSD: [] };
    let successCount = 0;
    let lastExtractedText = '';

    for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        loaderText.textContent = `Procesando: ${file.name} (${i + 1}/${selectedFiles.length})`;
        
        const extractedText = await extractTextFromPDF(file);
        lastExtractedText = extractedText;
        const match = extractedText.match(regexResolucion);
        
        if (match) {
            const numero = parseInt(match[1].trim(), 10);
            const anio = match[2].trim();
            const tipo = match[3].trim().toUpperCase(); // CESD, CSD, DSD
            
            if (processedFiles[tipo] !== undefined) {
                processedFiles[tipo].push({
                    originalFile: file,
                    numero: numero,
                    anio: anio,
                    tipo: tipo,
                    // Estructura requerida: [numero]-[tipo]-[anio].pdf
                    newName: `${numero}-${tipo}-${anio}.pdf`
                });
                successCount++;
            }
        }
    }
    
    loader.classList.add('hidden');
    processBtn.disabled = false;
    
    if (successCount === 0) {
        let sample = lastExtractedText.replace(/\s+/g, ' ').substring(0, 150);
        showMessage(`No se detectó el formato. Texto leído: "${sample}..."`, 'error');
        // Para debugging en consola:
        console.log("Texto completo del último PDF:", lastExtractedText);
        return;
    }
    
    buildTables();
    resultsPanel.classList.remove('hidden');
    summaryText.innerHTML = `Se procesaron y clasificaron correctamente <strong>${successCount}</strong> de ${selectedFiles.length} archivos.`;
}

function buildTables() {
    renderTable('CESD', document.getElementById('list-cesd'));
    renderTable('CSD', document.getElementById('list-csd'));
    renderTable('DSD', document.getElementById('list-dsd'));
}

function renderTable(tipo, container) {
    const list = processedFiles[tipo];
    container.innerHTML = ''; // Limpiar
    
    if (list.length === 0) {
        container.innerHTML = `<div class="empty-state">0 archivos en ${tipo}</div>`;
        return;
    }
    
    // Ordenar de menor a mayor
    list.sort((a, b) => a.numero - b.numero);
    
    const min = list[0].numero;
    const max = list[list.length - 1].numero;
    
    // Obtener array con todos los números encontrados
    const numerosEncontrados = list.map(item => item.numero);
    
    let faltaHTML = '';
    let faltantesCount = 0;
    
    // Buscar los que faltan entre min y max
    for (let i = min; i <= max; i++) {
        if (!numerosEncontrados.includes(i)) {
            // Asumimos el mismo año del primer elemento por practicidad visual, u ocultamos el año
            faltaHTML += `<div class="missing-number"><span>Falta Secuencia:</span> <strong>${i}</strong></div>`;
            faltantesCount++;
        }
    }
    
    if (faltantesCount === 0) {
        container.innerHTML = `<div style="text-align:center; padding:1rem; color:var(--success)">¡Secuencia perfecta!<br>Del ${min} al ${max}</div>`;
    } else {
        container.innerHTML = `<div style="margin-bottom:1rem; font-size:0.9rem; text-align:center;">Mostrando faltantes (Rango: ${min}-${max})</div>` + faltaHTML;
    }
}

async function exportFiles() {
    if (!window.showDirectoryPicker) {
        showMessage('Tu navegador no soporta el guardado directo de carpetas. Se recomienda Google Chrome o Edge.', 'error');
        return;
    }
    
    try {
        // Pedir al usuario que seleccione la carpeta destino
        const directoryHandle = await window.showDirectoryPicker({
            mode: 'readwrite',
            startIn: 'desktop'
        });
        
        exportBtn.disabled = true;
        exportBtn.innerHTML = '<div class="spinner" style="width:20px;height:20px;border-width:3px;"></div> Exportando...';
        
        let savedCount = 0;
        
        // Iterar en las carpetas CSD, DSD, CESD
        for (const tipo of ['CESD', 'CSD', 'DSD']) {
            const archivos = processedFiles[tipo];
            
            if (archivos.length > 0) {
                // Verificar si existe o crear la carpeta del tipo
                const folderHandle = await directoryHandle.getDirectoryHandle(tipo, { create: true });
                
                for (const item of archivos) {
                    // Crear archivo en la carpeta seleccionada
                    const fileHandle = await folderHandle.getFileHandle(item.newName, { create: true });
                    const writableStream = await fileHandle.createWritable();
                    
                    // Escribir el blob original al nuevo archivo
                    await writableStream.write(item.originalFile);
                    await writableStream.close();
                    savedCount++;
                }
            }
        }
        
        showMessage(`¡Éxito! ${savedCount} archivos se han exportado y organizado correctamente en tu carpeta seleccionada.`, 'success');
        
    } catch (err) {
        console.error(err);
        if (err.name === 'AbortError') {
            showMessage('Acción cancelada. No se seleccionó la carpeta destino.', 'error');
        } else {
            showMessage('Ocurrió un error al guardar los archivos. Permisos denegados o API no funcional.', 'error');
        }
    } finally {
        exportBtn.disabled = false;
        exportBtn.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" class="icon"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg> Seleccionar Carpeta Destino y Guardar';
    }
}
