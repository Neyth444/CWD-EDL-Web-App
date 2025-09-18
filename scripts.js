/*
============================================================
 Script principal de l'app "État des lieux" pour l'entreprise CWD.
 Auteur : Arthur P. — https://arthur.pro — Licence MIT
 Fichier : scripts.js — gère les signatures, l'UI des éléments/points, et la génération PDF.
 Version : 1.3 — 2024-06-10
 Site de démo : local
 Repo GitHub : https://github.com/neyth444/CWD-EDL-Web-App
============================================================


GROS PLAN DU FICHIER :
1) Signatures & preview photos :  dessine sur des canvas (vendeur/client) + aperçu des photos choisies.
2) UI des éléments/points :  gère une liste d'éléments (ou des points cliquables sur des vues SVG) + édition de 4 zones texte.
3) Hotspots (points) :  place des points sur des vues (gauche, droite, avant, toit, arrière) et on change leur état si on a rempli des zones.
4) Génération PDF : import dynamique jsPDF + AutoTable, puis construction d'un PDF propre (entête, footer, photos, PTG, OR, détails, signatures).

*/

/* ========= Signatures & Preview ========= */
function initCanvas(id) {
  // Récupère le canvas par son id et le contexte 2D pour dessiner
  const canvas = document.getElementById(id);
  const ctx = canvas.getContext("2d");

  // petit flag pour savoir si on est en train de dessiner (mousedown/touchstart)
  let drawing = false;

  // démarre le dessin (clic/touch) et trace direct un 1er point
  function startDraw(e) { drawing = true; draw(e); }

  // stoppe le dessin et "coupe" le trait pour éviter de relier les lignes entre elles
  function endDraw() { drawing = false; ctx.beginPath(); }

  // fonction principale de dessin (souris ou doigt)
  function draw(e) {
    if (!drawing) return; // si on ne dessine pas, on ne fait rien

    //  calcule la position du curseur relativement au canvas
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX ?? e.pageX) - rect.left;
    const y = (e.clientY ?? e.pageY) - rect.top;

    // style du trait : fin, arrondi, noir
    ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.strokeStyle = "black";

    //  trace un segment jusqu'au point (x,y), on dessine, puis on recommence depuis là
    ctx.lineTo(x, y); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, y);
  }

  // listeners pour la souris
  canvas.addEventListener("mousedown", startDraw);
  canvas.addEventListener("mouseup", endDraw);
  canvas.addEventListener("mousemove", draw);

  // listeners pour le tactile (mobile/tablette)
  canvas.addEventListener("touchstart", (e) => startDraw(e.touches[0]));
  canvas.addEventListener("touchend", endDraw);
  canvas.addEventListener("touchmove", (e) => { draw(e.touches[0]); e.preventDefault(); });
}

function clearCanvas(id) {
  // efface totalement un canvas (utile si on veut recommencer)
  const c = document.getElementById(id);
  c.getContext("2d").clearRect(0, 0, c.width, c.height);
}

//  initialise les 2 zones de signature au chargement
initCanvas("signature-vendeur");
initCanvas("signature-client");

// aperçu des photos uploadées (on affiche des miniatures pour que l'utilisateur voie ce qu'il a ajouté)
document.getElementById("photos")?.addEventListener("change", function () {
  const preview = document.getElementById("preview");
  preview.innerHTML = ""; // on vide l'ancien aperçu

  for (const file of this.files) {
    const reader = new FileReader();
    reader.onload = e => {
      const img = document.createElement("img");
      img.src = e.target.result;
      img.className = "max-w-[150px] border rounded shadow"; // mini style sympa
      preview.appendChild(img);
    };
    reader.readAsDataURL(file); // transforme le fichier en dataURL (image en base64)
  }
});

/* ================== ÉLÉMENTS & ZONES (UI) ================== */
// liste d'éléments standards de carrosserie (tu peux en ajouter côté UI aussi)
const ELEMENT_NAMES = [
  'Pare-chocs avant','Pare-chocs arrière','Capot','Coffre',
  'Aile avant gauche','Aile avant droite','Aile arrière gauche','Aile arrière droite',
  'Portière gauche','Portière droite','Rétroviseur gauche','Rétroviseur droit',
  'Toit','Toit ouvrant','Pare-brise','Antenne',
  'Phare gauche','Phare droit','Feu gauche','Feu droit'
];

// stockage en mémoire des éléments ajoutés + leurs 4 zones (Map = super pratique pour associer nom => données)
const elementsData = new Map();
let currentElement = null; // l'élément qu'on est en train d'éditer mtn

function openElementEditor(name) {
  // ouvre le panneau d'édition pour un élément/point donné
  currentElement = name;
  document.getElementById('editor-title').textContent = 'Édition de : ' + name;

  // Si l'élément existe déjà, on préremplit les champs (sinon on met des vides)
  const prev = elementsData.get(name) || { z1:'', z2:'', z3:'', z4:'' };
  document.getElementById('zone1').value = prev.z1;
  document.getElementById('zone2').value = prev.z2;
  document.getElementById('zone3').value = prev.z3;
  document.getElementById('zone4').value = prev.z4;

  //  affiche l'éditeur et on scrolle pour être bien en vue
  document.getElementById('element-editor').classList.remove('hidden');
  document.getElementById('elements-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function refreshElementsTable() {
  // rafraîchit la table qui liste tt les éléments + leurs zones
  const tbody = document.getElementById('elements-tbody');
  tbody.innerHTML = '';

  if (elementsData.size === 0) {
    tbody.innerHTML = `<tr><td class="p-2 text-gray-500" colspan="6">Aucun élément enregistré.</td></tr>`;
    return;
  }

  for (const [name, z] of elementsData) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="p-2 font-medium">${name}</td>
      <td class="p-2">${z.z1 || '—'}</td>
      <td class="p-2">${z.z2 || '—'}</td>
      <td class="p-2">${z.z3 || '—'}</td>
      <td class="p-2">${z.z4 || '—'}</td>
      <td class="p-2">
        <button class="text-black mr-3 underline" data-action="edit">Éditer</button>
        <button class="text-gray-700 underline" data-action="delete">Supprimer</button>
      </td>`;

    // bouton Éditer : ré-ouvre l'éditeur pour cet élément
    tr.querySelector('[data-action="edit"]').addEventListener('click', () => openElementEditor(name));

    // bouton Supprimer : enlève de la Map + MAJ visuelle des hotspots
    tr.querySelector('[data-action="delete"]').addEventListener('click', () => {
      elementsData.delete(name);
      refreshElementsTable();
      updateHotspotStates();
    });

    tbody.appendChild(tr);
  }
}

function initElementsUI() {
  // prépare le select (picker) avec la liste des éléments + la liste des points (hotspots)
  const picker = document.getElementById('element-picker');
  picker.innerHTML = '<option value="">— Sélection —</option>' +
    ELEMENT_NAMES.map(n => `<option value="${n}">${n}</option>`).join('') +
    allPointNames().map(n => `<option value="${n}">${n}</option>`).join('');

  // bouton "Ajouter" : soit on prend le texte libre, soit la valeur du select
  document.getElementById('btn-add-element').addEventListener('click', () => {
    const val = document.getElementById('element-custom').value.trim() || picker.value;
    if (!val) { alert('Choisis un élément ou saisis un nom.'); return; }
    openElementEditor(val);
  });

  // bouton "Annuler" : referme l'éditeur
  document.getElementById('btn-cancel-edit').addEventListener('click', () => {
    document.getElementById('element-editor').classList.add('hidden');
    currentElement = null;
  });

  // bouton "Enregistrer" : sauvegarde dans la Map + refresh UI + MAJ hotspots
  document.getElementById('btn-save-element').addEventListener('click', () => {
    if (!currentElement) return;
    const z1 = document.getElementById('zone1').value.trim();
    const z2 = document.getElementById('zone2').value.trim();
    const z3 = document.getElementById('zone3').value.trim();
    const z4 = document.getElementById('zone4').value.trim();
    elementsData.set(currentElement, { z1, z2, z3, z4 });
    refreshElementsTable();
    updateHotspotStates();
    document.getElementById('element-editor').classList.add('hidden');
    currentElement = null;
  });

  refreshElementsTable(); // 1er affichage
}

/* ===================== HOTSPOTS EN POINTS ===================== */
// viewBox par défault (1000x500).
//  
const LEFT_POINTS = [
  [1,290],[90,250],[200,290],[340,380],[330,210],[580,210],[650,210],[650,370],[240,400],
  [570,370],[810,350],[865,210],[610,50],[930,240],
  [830,400],[1050,230],[1150,250]
];
// avant : 2 points (ex: pare-chocs/zone centrale). Tu peux en ajouter si tu veux.
const FRONT_POINTS = [ [300,375],[700,375] ];

// toit : grille de points longs (10 points ici). Idée : repérer rayures/bosses sur le toit.
const ROOF_POINTS  = [
  [165,45],[145,410],[290,780],[290,1350],[260,1800],
  [810,45],[835,410],[687,780],[690,1350],[720,1800]
];

// arrière : 4 points (pare-chocs/coins/feux)
const REAR_POINTS  = [ [370,240],[645,240],[300,290],[720,290],[250,380],[770 ,380] ];

// côté droit = miroir du côté gauche par rapport à 1000 (largeur du viewBox)
const RIGHT_POINTS = LEFT_POINTS.map(([x,y]) => [980 - x, y]);

function allPointNames() {
  // génère des libellés "Côté gauche - P01", etc., pour tout mapper proprement
  const mk = (prefix, n) => Array.from({length:n}, (_,i) => `${prefix} - P${String(i+1).padStart(2,'0')}`);
  return [
    ...mk('Côté gauche', LEFT_POINTS.length),
    ...mk('Côté droit', RIGHT_POINTS.length),
    ...mk('Avant', FRONT_POINTS.length),
    ...mk('Toit', ROOF_POINTS.length),
    ...mk('Arrière', REAR_POINTS.length),
  ];
}

function renderDots(svg, points, prefix) {
  // dessine des points cliquables (cercles + numéros) dans un <svg> passé en param.
  svg.innerHTML = '';

  points.forEach(([x,y], idx) => {
    const label = `${prefix} - P${String(idx+1).padStart(2,'0')}`; // nom unique du point

    // <g> contiendra le cercle + le texte => + simple à gérer au clic
    const g = document.createElementNS('http://www.w3.org/2000/svg','g');
    g.setAttribute('class','dot');
    g.setAttribute('data-element', label);

    // le rond
    const c = document.createElementNS('http://www.w3.org/2000/svg','circle');
    c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', 16);

    // le texte (numéro du point), centré
    const t = document.createElementNS('http://www.w3.org/2000/svg','text');
    t.setAttribute('x', x); t.setAttribute('y', y+5);
    t.setAttribute('text-anchor','middle');
    t.textContent = idx+1;

    g.appendChild(c); g.appendChild(t);

    // au clic sur le point => on ouvre l'éditeur pour saisir les 4 zones de ce point précis
    g.addEventListener('click', () => openElementEditor(label));

    svg.appendChild(g);
  });
}

function setupPointHotspots() {
  // pour chaque SVG avec la classe .hotspot-svg,  regarde data-view et on dessine les bons points
  document.querySelectorAll('.hotspot-svg').forEach(svg => {
    const view = svg.dataset.view;
    if (view === 'left')  renderDots(svg, LEFT_POINTS, 'Côté gauche');
    if (view === 'right') renderDots(svg, RIGHT_POINTS, 'Côté droit');
    if (view === 'front') renderDots(svg, FRONT_POINTS, 'Avant');
    if (view === 'roof')  renderDots(svg, ROOF_POINTS, 'Toit');
    if (view === 'rear')  renderDots(svg, REAR_POINTS, 'Arrière');
  });
  updateHotspotStates(); // après le rendu,  colore ceux qui ont du texte saisi (classe .filled)
}

function updateHotspotStates() {
  // ajoute/enlève la classe .filled sur les points qui ont au moins une zone non vide
  document.querySelectorAll('.hotspot-svg .dot').forEach(el => {
    const name = el.dataset.element;
    const data = elementsData.get(name);
    const hasAny = data && (data.z1 || data.z2 || data.z3 || data.z4);
    el.classList.toggle('filled', !!hasAny);
  });
}

// quand la page est chargée : on prépare l'UI et on place les hotspots
document.addEventListener('DOMContentLoaded', () => {
  initElementsUI();
  setupPointHotspots();
});

/* =================== Génération PDF (jsPDF dynamique) =================== */
function loadScript(src) {
  // charge un script JS à la volée (CDN). Pratique pr éviter de charger jsPDF si on ne fait pas de PDF.
  return new Promise((resolve, reject) => {
    if ([...document.scripts].some(s => s.src === src)) return resolve(); // déjà chargé => on skip
    const s = document.createElement('script');
    s.src = src; s.onload = () => resolve(); s.onerror = () => reject(new Error('Erreur de chargement: ' + src));
    document.head.appendChild(s);
  });
}

async function ensurePdfLibs() {
  // vérifie/charge jsPDF + plugin AutoTable. On fait qq tests pour être sûr que tt est ok.
  if (!(window.jspdf && window.jspdf.jsPDF)) {
    await loadScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');
  }
  const { jsPDF } = window.jspdf;
  const test = new jsPDF();
  if (typeof test.autoTable !== 'function') {
    await loadScript('https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js');
  }
  const check = new jsPDF();
  if (typeof check.autoTable !== 'function') throw new Error("AutoTable n'a pas pu être chargé.");
}

// mini thème pour un rendu cohérent
const THEME = {
  primary: [0, 0, 0],      // couleur principale (noir)
  text: [0, 0, 0],         // couleur du texte
  muted: [120, 120, 120],  // gris du footer
  page: { w: 210, h: 297 },// taille A4 en mm
  margin: { x: 15, y: 20 },
};

function addHeader(doc, title, logoDataUrl) {
  // bandeau en haut de chaque page + logo à gauche + titre centré
  doc.setFillColor(...THEME.primary);
  doc.rect(0, 0, THEME.page.w, 18, 'F');
  if (logoDataUrl) doc.addImage(logoDataUrl, 'PNG', 10, 3, 25, 12);
  doc.setTextColor(255,255,255);
  doc.setFont('helvetica','bold'); doc.setFontSize(13);
  doc.text(title, THEME.page.w/2, 11, { align:'center' });
  doc.setTextColor(...THEME.text);
}

function addFooterAllPages(doc) {
  // ajoute un footer simple (nom, date du jour, pagination) sur toutes les pages
  const n = doc.getNumberOfPages();
  const date = new Date().toLocaleDateString();
  for (let i=1;i<=n;i++){
    doc.setPage(i);
    doc.setFontSize(9); doc.setTextColor(...THEME.muted);
    doc.text(`CarWashDetailing — ${date} — Page ${i}/${n}`, THEME.page.w/2, THEME.page.h-8, {align:'center'});
    doc.setTextColor(...THEME.text);
  }
}

function addSectionTitle(doc, text, y) {
  // petit helper pour titrer les sections dans le PDF
  doc.setFont('helvetica','bold'); doc.setFontSize(14);
  doc.text(text, THEME.margin.x, y);
  return y+8;
}

function addLabelValue(doc, label, value, x, y) {
  // affiche une ligne style "Label: Valeur" avec un label en gras
  doc.setFont('helvetica','bold'); doc.setFontSize(11);
  doc.text(label, x, y);
  doc.setFont('helvetica','normal'); doc.text(value || '—', x+30, y);
  return y+8;
}

function ensureSpace(doc, y, needed=20, titleForNewPage=null, logo=null) {
  // check si y + needed dépasse la page => si oui, on ajoute une page et on remet un header
  if (y + needed > THEME.page.h - 20) {
    doc.addPage(); addHeader(doc, titleForNewPage || 'État des lieux', logo);
    return 28; // nouvelle marge haute après header
  }
  return y;
}

function imgElToDataURL(imgEl, maxW=1600, maxH=1200, mime='image/jpeg', quality=0.85) {
  // convertit un <img> du DOM en dataURL, en le redimensionnant pour éviter des pdf énormes
  return new Promise(resolve => {
    if (!imgEl) return resolve(null);
    const doIt = () => {
      try {
        const w = imgEl.naturalWidth || imgEl.width || 1;
        const h = imgEl.naturalHeight || imgEl.height || 1;
        const ratio = Math.min(maxW/w, maxH/h, 1);
        const cw = Math.max(1, Math.round(w*ratio));
        const ch = Math.max(1, Math.round(h*ratio));
        const c = document.createElement('canvas'); c.width=cw; c.height=ch;
        c.getContext('2d').drawImage(imgEl, 0, 0, cw, ch);
        resolve(c.toDataURL(mime, quality));
      } catch(e) { resolve(null); }
    };
    if (imgEl.complete) doIt(); else imgEl.onload = doIt;
  });
}

async function addImageFit(doc, dataUrl, box, border=false, type='JPEG') {
  // place une image dans un "cadre" (box) en gardant les proportions, centrée.
  if (!dataUrl) return;
  const img = await new Promise(res => { const i=new Image(); i.onload=()=>res(i); i.onerror=()=>res(null); i.src=dataUrl; });
  if (!img) return;
  const ratio = Math.min(box.w/img.width, box.h/img.height);
  const w = Math.max(1, img.width*ratio);
  const h = Math.max(1, img.height*ratio);
  const x = box.x + (box.w - w)/2;
  const y = box.y + (box.h - h)/2;
  doc.addImage(dataUrl, type, x, y, w, h);
  if (border) { doc.setDrawColor(230); doc.rect(box.x, box.y, box.w, box.h); doc.setDrawColor(0); }
}

function getORData() {
  // récupère dans la page tt ce qui ressemble à des cases à cocher (checklist OR)
  const items = Array.from(document.querySelectorAll('section input[type=checkbox]'))
    .map(cb => ({ name: cb.parentElement.textContent.trim().replace(/\s+/g,' '), checked: cb.checked }));
  const notes = (document.getElementById('or-text')?.value || '').trim();
  return { items, notes };
}

async function _genererPDF() {
  // fonction "grosse prod" : on génère le PDF complet (multi-pages) à partir des infos de la page
  await ensurePdfLibs();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit:'mm', format:'a4', compress:true });

  //  choppe le logo présent dans le header du site pr le coller dans le PDF
  const logo = await imgElToDataURL(document.querySelector('header img'), 600, 300, 'image/png', 0.92);

  /* --- PAGE 1 : Infos véhicule --- */
  addHeader(doc, 'État des lieux véhicule', logo);
  let y = 28; // position verticale de départ
  y = addSectionTitle(doc, 'Informations véhicule', y);
  y = ensureSpace(doc, y, 30, 'État des lieux', logo);

  //  lit les champs texte depuis le DOM (marque, modèle, etc.)
  const info = {
    marque: document.getElementById('marque')?.value || '',
    modele: document.getElementById('modele')?.value || '',
    annee:  document.getElementById('annee')?.value  || '',
    immat:  document.getElementById('immatriculation')?.value || ''
  };

  // petit encadré autour des infos
  doc.setDrawColor(220);
  doc.roundedRect(THEME.margin.x - 2, y - 6, THEME.page.w - 2*THEME.margin.x + 4, 32, 2, 2);
  y = addLabelValue(doc, 'Marque', info.marque, THEME.margin.x, y);
  y = addLabelValue(doc, 'Modèle', info.modele, THEME.margin.x, y);
  y = addLabelValue(doc, 'Année',  info.annee,  THEME.margin.x, y);
  y = addLabelValue(doc, 'Immat.', info.immat,  THEME.margin.x, y);

  /* --- PHOTOS (grille 2 colonnes) --- */
  const files = document.getElementById('photos')?.files || [];
  if (files.length) {
    doc.addPage(); addHeader(doc, 'Photos du véhicule', logo); y = 28;

    //  affiche les photos en 2 colonnes, avec une légende "Photo 1", "Photo 2", etc.
    const colW = (THEME.page.w - THEME.margin.x*2 - 10)/2, rowH = 65;
    let col = 0;

    for (let i=0; i<files.length; i++) {
      const dataUrl = await new Promise((res, rej) => { const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsDataURL(files[i]); });
      y = ensureSpace(doc, y, rowH + 18, 'Photos du véhicule', logo);
      const x = THEME.margin.x + col * (colW + 10);
      await addImageFit(doc, dataUrl, { x, y, w: colW, h: rowH }, true, 'JPEG');
      doc.setFontSize(10); doc.text(`Photo ${i+1}`, x, y + rowH + 6);
      col = (col+1) % 2; if (col===0) y += rowH + 18; // retour à la ligne qd 2 colonnes remplies
    }
  }

  /* --- PTG --- */
  const ptg = (document.getElementById('ptg')?.value || '').trim();
  if (ptg) {
    doc.addPage(); addHeader(doc, 'Rapport PTG', logo); y = 28;
    y = addSectionTitle(doc, 'Rapport PTG', y);
    doc.setFont('helvetica','normal'); doc.setFontSize(12);

    //  coupe le gros texte en lignes pour tenir dans la largeur
    const lines = doc.splitTextToSize(ptg, THEME.page.w - THEME.margin.x*2);
    for (const line of lines) {
      y = ensureSpace(doc, y, 8, 'Rapport PTG', logo);
      doc.text(line, THEME.margin.x, y); y += 6.5;
    }
  }

  /* --- OR (AutoTable) --- */
  const { items: orItems, notes: orNotes } = getORData();
  doc.addPage(); addHeader(doc, 'Ordre de Réparation', logo); y = 28;
  y = addSectionTitle(doc, 'Ordre de Réparation', y);

  //  tableau coche/à faire : AutoTable s'occupe du rendu propre en mode grille
  doc.autoTable({
    startY: y + 2,
    theme: 'grid',
    head: [['Élément', 'À faire']],
    body: orItems.map(it => [it.name, it.checked ? 'Oui' : 'Non']),
    styles: { fontSize: 11, cellPadding: 3 },
    headStyles: { fillColor: THEME.primary, textColor: 255 },
    margin: { left: THEME.margin.x, right: THEME.margin.x },
  });

  y = doc.lastAutoTable.finalY + 8;

  // notes libres sous le tableau (si présentes)
  if (orNotes) {
    doc.setFont('helvetica','bold'); doc.text('Notes :', THEME.margin.x, y);
    doc.setFont('helvetica','normal');
    const noteLines = doc.splitTextToSize(orNotes, THEME.page.w - THEME.margin.x*2);
    y += 6;
    for (const line of noteLines) {
      y = ensureSpace(doc, y, 8, 'Ordre de Réparation', logo);
      doc.text(line, THEME.margin.x, y); y += 6;
    }
  }

  /* --- DÉTAILS PAR ÉLÉMENT (4 zones) --- */
  if (elementsData.size > 0) {
    doc.addPage(); addHeader(doc, 'Rapport PTG', logo); y = 28;
    y = addSectionTitle(doc, 'Détails par élément', y);

    //  transforme la Map en lignes pour le tableau (Nom + 4 zones)
    const rows = [];
    for (const [name, z] of elementsData) {
      rows.push([ name, z.z1 || '—', z.z2 || '—', z.z3 || '—', z.z4 || '—' ]);
    }

    doc.autoTable({
      startY: y + 2,
      theme: 'grid',
      head: [['Élément', 'Zone 1', 'Zone 2', 'Zone 3', 'Zone 4']],
      body: rows,
      styles: { fontSize: 11, cellPadding: 3 },
      headStyles: { fillColor: THEME.primary, textColor: 255 },
      margin: { left: THEME.margin.x, right: THEME.margin.x },
    });
  }

  /* --- Signatures --- */
  // on convertit les 2 canvas de signature en images (dataURL) pour les coller dans le PDF
  const vend = document.getElementById('signature-vendeur')?.toDataURL('image/png');
  const cli  = document.getElementById('signature-client')?.toDataURL('image/png');

  doc.addPage(); addHeader(doc, 'Signatures', logo);
  doc.setFont('helvetica','bold'); doc.setFontSize(13);
  doc.text('Signatures', THEME.margin.x, 28);
  doc.setFont('helvetica','normal'); doc.setFontSize(12);

  const ySigTop = 34, xRight = THEME.margin.x + 100;
  doc.text('Vendeur :', THEME.margin.x, ySigTop);
  await addImageFit(doc, vend, { x: THEME.margin.x, y: ySigTop + 4, w: 80, h: 40 }, true, 'PNG');

  doc.text('Client :', xRight, ySigTop);
  await addImageFit(doc, cli, { x: xRight, y: ySigTop + 4, w: 80, h: 40 }, true, 'PNG');

  // footer sur tt le doc + téléchargement
  addFooterAllPages(doc);
  doc.save('etat_des_lieux.pdf');
}

// wrapper public, pratique à appeler depuis un bouton HTML via onclick="genererPDF()"
window.genererPDF = async function () {
  try { await _genererPDF(); }
  catch (err) { console.error(err); alert("Erreur pendant la génération PDF : " + (err?.message || err)); }
};
