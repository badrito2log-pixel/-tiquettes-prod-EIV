class EtiquetteGenerator {
    constructor() {
        this.donnees = [];
        this.ligneActuelle = 1;
        this.symboleActuel = '98231002';
        this.zoomLevel = 100;
        this.estCustom = false; // true quand un bouton custom est actif

        this.configSequences = {
            '98231002': { fin: 110,  nom: 'AUTOMATE SIROCCO', lettres: 'AA' },
            '98231004': { fin: 110,  nom: 'MODULE ETHERNET',  lettres: 'AA' },
            '98231005': { fin: 1100, nom: 'MODULE ETHERNET',  lettres: 'AA' },
            '98231010': { fin: 220,  nom: 'CARTE 1 PORT',     lettres: 'AA' },
            '98231015': { fin: 2400, nom: 'MODULE ALIMEN',    lettres: 'AA' },
            '98231012': { fin: 240,  nom: 'CARTE 8 ENTREES',  lettres: 'AA' },
            '98231014': { fin: 8400, nom: 'CARTE 8 SORTIES',  lettres: 'AA' },
            '98231027': { fin: 1100, nom: 'MODULE ALIMENT',   lettres: 'AA' }
        };

        this.canvasWidth  = 1323;
        this.canvasHeight = 794;

        this.donneesParSymbole = {};
        this.qrCache = new Map();
        this.isDrawing = false;
        this.pendingDraw = false;
        this.inputDebounceTimer = null;
        this.generationEnCours = false;

        this.genererToutesLesSequences();
        this.symboles = Object.keys(this.donneesParSymbole);
        this.init();
    }

    genererToutesLesSequences() {
        for (let id in this.configSequences) {
            const conf = this.configSequences[id];
            this.donneesParSymbole[id] = [];
            for (let i = 1; i <= conf.fin; i++) {
                this.donneesParSymbole[id].push({
                    id, type: 'ROCK', nom: conf.nom,
                    lettres: conf.lettres,
                    numero: String(i).padStart(5, '0')
                });
            }
        }
    }

    init() {
        this.chargerDonneesSymbole(this.symboleActuel);
        this.genererMenuSymboles();
        this.initEvenements();
        this.initCustomSymboles();
        this.initTotalEditable();
        this.dessinerEtiquette();
    }

    chargerDonneesSymbole(symbole) {
        this.donnees = this.donneesParSymbole[symbole] || [];
        this.ligneActuelle = 1;
        this.estCustom = false;
        this.mettreAJourStats();
        this.mettreAJourAffichage();
    }

    genererMenuSymboles() {
        const container = document.getElementById('symboles');
        if (!container) return;
        const fragment = document.createDocumentFragment();
        this.symboles.forEach(symbole => {
            const div = document.createElement('div');
            div.className = 'symbole-item';
            if (symbole === this.symboleActuel) div.classList.add('active');
            div.textContent = symbole;
            div.onclick = () => {
                // Désactiver les customs
                document.getElementById('custom-1')?.classList.remove('active');
                document.getElementById('custom-2')?.classList.remove('active');
                this.symboleActuel = symbole;
                document.querySelectorAll('.symbole-item:not(.custom-item)').forEach(el => el.classList.remove('active'));
                div.classList.add('active');
                this.chargerDonneesSymbole(symbole);
            };
            fragment.appendChild(div);
        });
        container.innerHTML = '';
        container.appendChild(fragment);
    }

    /* ── BOUTONS PERSONNALISÉS ── */
    initCustomSymboles() {
        [1, 2].forEach(slot => {
            const btn   = document.getElementById('custom-' + slot);
            const input = document.getElementById('custom-input-' + slot);
            if (!btn || !input) return;

            // Clic sur le bouton = activer CE slot custom
            btn.addEventListener('click', (e) => {
                if (e.target === input) return; // laisser le focus à l'input
                const val = input.value.trim();
                if (!val) {
                    input.focus();
                    return;
                }
                this.activerCustom(slot, val);
            });

            // Appui Entrée dans l'input = valider et activer
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    const val = input.value.trim();
                    if (val) this.activerCustom(slot, val);
                    input.blur();
                }
            });

            // Stopper la propagation du click sur l'input
            input.addEventListener('click', (e) => e.stopPropagation());
        });
    }

    activerCustom(slot, symboleId) {
        // Désactiver tous les symboles standards
        document.querySelectorAll('.symbole-item:not(.custom-item)').forEach(el => el.classList.remove('active'));
        // Désactiver l'autre custom
        const autreSlot = slot === 1 ? 2 : 1;
        document.getElementById('custom-' + autreSlot)?.classList.remove('active');

        // Activer ce slot
        document.getElementById('custom-' + slot)?.classList.add('active');

        // Générer une séquence vide basée sur le total actuel
        const totalInput = document.getElementById('total-custom');
        const total = parseInt(totalInput?.value) || 100;

        this.symboleActuel = symboleId;
        this.estCustom = true;

        // Créer les données custom avec le symbole saisi
        this.donnees = [];
        for (let i = 1; i <= total; i++) {
            this.donnees.push({
                id: symboleId,
                type: 'ROCK',
                nom: '',
                lettres: '',
                numero: String(i).padStart(5, '0')
            });
        }

        this.ligneActuelle = 1;
        this.mettreAJourStats();
        this.mettreAJourAffichage();
    }

    /* ── TOTAL MODIFIABLE ── */
    initTotalEditable() {
        const totalInput = document.getElementById('total-custom');
        if (!totalInput) return;

        totalInput.addEventListener('change', () => {
            const nouvelleVal = parseInt(totalInput.value);
            if (!nouvelleVal || nouvelleVal < 1) {
                totalInput.value = this.donnees.length;
                return;
            }

            if (this.estCustom) {
                // Reconstruire les données custom avec le nouveau total
                const id = this.donnees[0]?.id || '';
                const type = this.donnees[0]?.type || 'ROCK';
                const nom = this.donnees[0]?.nom || '';
                const lettres = this.donnees[0]?.lettres || '';
                this.donnees = [];
                for (let i = 1; i <= nouvelleVal; i++) {
                    this.donnees.push({
                        id, type, nom, lettres,
                        numero: String(i).padStart(5, '0')
                    });
                }
            } else {
                // Mode standard : tronquer ou étendre les données
                const conf = this.configSequences[this.symboleActuel];
                if (!conf) return;
                this.donnees = [];
                for (let i = 1; i <= nouvelleVal; i++) {
                    this.donnees.push({
                        id: this.symboleActuel,
                        type: 'ROCK',
                        nom: conf.nom,
                        lettres: conf.lettres,
                        numero: String(i).padStart(5, '0')
                    });
                }
            }

            if (this.ligneActuelle > nouvelleVal) this.ligneActuelle = nouvelleVal;
            this.mettreAJourStats();
            this.mettreAJourAffichage();
        });

        // Empêcher la molette de changer la valeur accidentellement
        totalInput.addEventListener('wheel', e => e.preventDefault());
    }

    initEvenements() {
        const $ = id => document.getElementById(id);

        $('btn-first')?.addEventListener('click', () => this.allerLigne(1));
        $('btn-prev')?.addEventListener('click',  () => this.lignePrec());
        $('btn-next')?.addEventListener('click',  () => this.ligneSuiv());
        $('btn-last')?.addEventListener('click',  () => this.allerLigne(this.donnees.length));

        const btnZoomMoins = document.querySelectorAll('.btn-zoom')[0];
        const btnZoomPlus  = document.querySelectorAll('.btn-zoom')[1];
        const btnZoomReset = document.querySelectorAll('.btn-zoom')[2];
        const zoomDisplay  = document.querySelector('.zoom-controls span');

        btnZoomMoins?.addEventListener('click', () => {
            this.zoomLevel = Math.max(1, this.zoomLevel - 10);
            this.updateZoomImmediate();
            if (zoomDisplay) zoomDisplay.textContent = this.zoomLevel + '%';
        });
        btnZoomPlus?.addEventListener('click', () => {
            this.zoomLevel = Math.min(300, this.zoomLevel + 10);
            this.updateZoomImmediate();
            if (zoomDisplay) zoomDisplay.textContent = this.zoomLevel + '%';
        });
        btnZoomReset?.addEventListener('click', () => {
            this.zoomLevel = 100;
            this.updateZoomImmediate();
            if (zoomDisplay) zoomDisplay.textContent = this.zoomLevel + '%';
        });

        $('btn-generer-un-JPG')?.addEventListener('click', e => { e.preventDefault(); this.genererUne(); });
        $('btn-generer-tout')?.addEventListener('click',   e => { e.preventDefault(); this.genererTout(); });

        ['nom', 'lettres', 'numero', 'type'].forEach(field => {
            $('edit-' + field)?.addEventListener('input', () => {
                clearTimeout(this.inputDebounceTimer);
                const data = this.donnees[this.ligneActuelle - 1];
                if (data) {
                    data[field] = $('edit-' + field).value;
                    this.inputDebounceTimer = setTimeout(() => this.dessinerEtiquette(), 150);
                }
            });
        });

        $('edit-id')?.addEventListener('input', () => {
            clearTimeout(this.inputDebounceTimer);
            const data = this.donnees[this.ligneActuelle - 1];
            if (data) {
                data.id = $('edit-id').value;
                this.inputDebounceTimer = setTimeout(() => this.dessinerEtiquette(), 150);
            }
        });
    }

    allerLigne(n) {
        if (n >= 1 && n <= this.donnees.length) {
            this.ligneActuelle = n;
            this.mettreAJourAffichage();
        }
    }
    lignePrec() { if (this.ligneActuelle > 1) this.allerLigne(this.ligneActuelle - 1); }
    ligneSuiv() { if (this.ligneActuelle < this.donnees.length) this.allerLigne(this.ligneActuelle + 1); }

    mettreAJourAffichage() {
        const ligneInput = document.getElementById('ligne-input');
        if (ligneInput) ligneInput.value = this.ligneActuelle;
        const data = this.donnees[this.ligneActuelle - 1];
        if (data) {
            const $ = id => document.getElementById(id);
            if ($('edit-id'))      $('edit-id').value      = data.id;
            if ($('edit-type'))    $('edit-type').value    = data.type || 'ROCK';
            if ($('edit-nom'))     $('edit-nom').value     = data.nom;
            if ($('edit-lettres')) $('edit-lettres').value = data.lettres;
            if ($('edit-numero'))  $('edit-numero').value  = data.numero;
        }
        this.dessinerEtiquette();
    }

    dessinerEtiquette() {
        if (this.isDrawing) { this.pendingDraw = true; return; }
        this.isDrawing = true;
        this.pendingDraw = false;
        requestAnimationFrame(() => {
            this._dessinerEtiquetteInternal();
            this.isDrawing = false;
            if (this.pendingDraw) this.dessinerEtiquette();
        });
    }

    _dessinerEtiquetteInternal() {
        const canvas = document.getElementById('canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        canvas.width  = this.canvasWidth;
        canvas.height = this.canvasHeight;
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const data = this.donnees[this.ligneActuelle - 1];
        if (!data) return;
        ctx.fillStyle = 'black';
        ctx.textAlign = 'left';
        this.dessinerContenu(ctx, canvas.width, canvas.height, data, 1);
        const scale = this.zoomLevel / 100;
        canvas.classList.toggle('zooming', this.zoomLevel !== 100);
        canvas.style.transform = 'scale(' + scale + ')';
        canvas.style.transformOrigin = 'center center';
    }

    dessinerContenu(ctx, w, h, data, scale) {
        const margeX     = 40 * scale;
        const largeurMax = 500 * scale;

        ctx.font = 'bold ' + (85 * scale) + 'px Arial';
        ctx.fillText(data.id, margeX, 110 * scale);

        ctx.font = 'bold ' + (95 * scale) + 'px Arial';
        const mots = (data.nom || '').split(' ');
        let ligne = '', lignes = [], y = 260 * scale;
        for (let i = 0; i < mots.length; i++) {
            const test = ligne + mots[i] + ' ';
            if (ctx.measureText(test).width > largeurMax && i > 0) {
                lignes.push(ligne.trim()); ligne = mots[i] + ' ';
            } else { ligne = test; }
        }
        lignes.push(ligne.trim());
        lignes.forEach(l => { ctx.fillText(l, margeX, y); y += 110 * scale; });

        const decalage = (lignes.length - 1) * 110 * scale;
        ctx.font = 'bold ' + (150 * scale) + 'px Arial';
        ctx.fillText(data.lettres, margeX, (500 * scale) + decalage);
        ctx.fillText(data.numero,  margeX, (680 * scale) + decalage);

        const qrKey = data.id + (data.type || 'ROCK') + data.lettres + data.numero;
        const qr    = this.getQRCode(qrKey);
        if (qr) {
            const qrSize   = 730 * scale;
            const cellSize = qrSize / qr.getModuleCount();
            const qrX      = w - qrSize - (30 * scale);
            const qrY      = (h - qrSize) / 2;
            for (let r = 0; r < qr.getModuleCount(); r++)
                for (let c = 0; c < qr.getModuleCount(); c++)
                    if (qr.isDark(r, c))
                        ctx.fillRect(qrX + c * cellSize, qrY + r * cellSize, cellSize, cellSize);
        }
    }

    getQRCode(qrData) {
        if (this.qrCache.has(qrData)) return this.qrCache.get(qrData);
        if (typeof qrcode === 'undefined') return null;
        const qr = qrcode(0, 'H');
        qr.addData(qrData);
        qr.make();
        this.qrCache.set(qrData, qr);
        return qr;
    }

    updateZoomImmediate() {
        const canvas = document.getElementById('canvas');
        if (!canvas) return;
        const scale = this.zoomLevel / 100;
        canvas.classList.toggle('zooming', this.zoomLevel !== 100);
        canvas.style.transform = 'scale(' + scale + ')';
        canvas.style.transformOrigin = 'center center';
    }

    genererUne() {
        const data = this.donnees[this.ligneActuelle - 1];
        if (!data) return;
        const scale = this.zoomLevel / 100;
        const W = this.canvasWidth  * scale;
        const H = this.canvasHeight * scale;
        const tmp = document.createElement('canvas');
        tmp.width = W; tmp.height = H;
        const ctx = tmp.getContext('2d');
        ctx.fillStyle = 'white'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = 'black'; ctx.textAlign = 'left';
        this.dessinerContenu(ctx, W, H, data, scale);
        const link = document.createElement('a');
        link.href     = tmp.toDataURL('image/jpeg', 0.95);
        link.download = 'Etiquette_50x30_' + this.zoomLevel + '%_' + data.id + '_' + data.numero + '.jpg';
        document.body.appendChild(link); link.click(); document.body.removeChild(link);
    }

    async genererTout() {
        if (this.generationEnCours) return;
        if (!window.showDirectoryPicker) { alert('Navigateur Chrome/Edge requis'); return; }

        const total = this.donnees.length;
        let dossierSymbole;

        try {
            const dirHandle = await window.showDirectoryPicker();
            dossierSymbole  = await dirHandle.getDirectoryHandle(
                this.symboleActuel + ' ' + this.zoomLevel + '%', { create: true }
            );
        } catch (e) {
            return;
        }

        this.generationEnCours = true;
        document.getElementById('btn-generer-tout').disabled   = true;
        document.getElementById('btn-generer-un-JPG').disabled = true;

        const overlay = document.createElement('div');
        overlay.id = 'progress-overlay';
        overlay.innerHTML =
            '<div id="progress-box">' +
            '<h3>GÉNÉRATION EN COURS</h3>' +
            '<div id="progress-count">0 / ' + total + '</div>' +
            '<div id="progress-bar-container"><div id="progress-bar"></div></div>' +
            '<div id="progress-info">Initialisation...</div>' +
            '</div>';
        document.body.appendChild(overlay);

        const progressCount = document.getElementById('progress-count');
        const progressBar   = document.getElementById('progress-bar');
        const progressInfo  = document.getElementById('progress-info');

        const scale = this.zoomLevel / 100;
        const W = this.canvasWidth  * scale;
        const H = this.canvasHeight * scale;
        const tmp = document.createElement('canvas');
        tmp.width = W; tmp.height = H;
        const ctx = tmp.getContext('2d', { alpha: false });

        const startTime     = Date.now();
        const originalLigne = this.ligneActuelle;
        let i = 0;

        const traiterUne = async () => {
            if (!this.generationEnCours) return;

            if (i >= total) {
                const mins = ((Date.now() - startTime) / 60000).toFixed(1);
                document.body.removeChild(overlay);
                document.getElementById('btn-generer-tout').disabled   = false;
                document.getElementById('btn-generer-un-JPG').disabled = false;
                this.generationEnCours = false;
                this.ligneActuelle = originalLigne;
                this.mettreAJourAffichage();
                this.qrCache.clear();
                alert('✅ Terminé ! ' + total + ' images enregistrées en ' + mins + ' minutes.');
                return;
            }

            const data = this.donnees[i];
            ctx.fillStyle = 'white'; ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = 'black'; ctx.textAlign = 'left';
            this.dessinerContenu(ctx, W, H, data, scale);

            try {
                const blob = await new Promise(res => tmp.toBlob(res, 'image/jpeg', 0.92));
                const fh   = await dossierSymbole.getFileHandle(data.id + '_' + data.numero + '.jpg', { create: true });
                const wr   = await fh.createWritable();
                await wr.write(blob);
                await wr.close();
            } catch (err) {
                console.warn('Image ' + i + ' ignorée :', err.message);
            }

            i++;

            const pct = Math.round((i / total) * 100);
            progressCount.textContent = i + ' / ' + total;
            progressBar.style.width   = pct + '%';

            if (i > 10) {
                const elapsed = (Date.now() - startTime) / 1000;
                const rate    = i / elapsed;
                const reste   = Math.ceil((total - i) / rate);
                progressInfo.textContent =
                    rate.toFixed(1) + ' img/s  —  Reste : ' +
                    Math.floor(reste / 60) + 'm ' + (reste % 60) + 's';
            }

            if (i % 300 === 0) this.qrCache.clear();

            setTimeout(traiterUne, 0);
        };

        setTimeout(traiterUne, 0);
    }

    mettreAJourStats() {
        const t1 = document.getElementById('total-lignes');
        const t2 = document.getElementById('total-custom');
        if (t1) t1.textContent = this.donnees.length;
        if (t2) t2.value       = this.donnees.length;
    }
}

document.addEventListener('DOMContentLoaded', () => { window.app = new EtiquetteGenerator(); });