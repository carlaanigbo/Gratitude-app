// Languages: English (default), Spanish and French.
// The app is written in English; tr('English text') gives the same text in the member's language.
// Members' own posts are never translated: they stay in the language they were written in.
export const LANGS = [['en','English'],['es','Español'],['fr','Français']];
export const BIBLE = { en:'World English Bible', es:'Reina-Valera 1909', fr:'Louis Segond 1910' };
let cur = 'en';
export const normLang = l => (LANGS.some(x => x[0] === l) ? l : 'en');
export function setLang(l){ cur = normLang(l); try { document.documentElement.lang = cur; } catch(e){} }
export const getLang = () => cur;
export const locale = () => ({ en:undefined, es:'es', fr:'fr-FR' })[cur]; // English follows the phone's own date style, as before
export const capFirst = s => s ? s.charAt(0).toLocaleUpperCase(locale()) + s.slice(1) : s;
export function tr(s, v){
  let r = (cur !== 'en' && DICT[cur][s]) || s;
  if (v) r = r.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? v[k] : m));
  return r;
}
// "11 December", "11 de diciembre", "1er janvier"
export function dayMonth(d){
  const m = monthName(d.getMonth()), n = d.getDate();
  if (cur === 'es') return `${n} de ${m}`;
  if (cur === 'fr') return `${n === 1 ? '1er' : n} ${m}`;
  return `${n} ${m}`;
}
const MONTHS = {
  en:['January','February','March','April','May','June','July','August','September','October','November','December'],
  es:['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'],
  fr:['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre']};
export const monthName = m => MONTHS[cur][m];

const THEMES = {
  en:['Purpose','Love','Forgiveness','Hope','Faith','Peace','Courage','Rest','Wisdom','Grace','Thankfulness','Joy'],
  es:['Propósito','Amor','Perdón','Esperanza','Fe','Paz','Valentía','Descanso','Sabiduría','Gracia','Gratitud','Alegría'],
  fr:['Vocation','Amour','Pardon','Espérance','Foi','Paix','Courage','Repos','Sagesse','Grâce','Reconnaissance','Joie']};
export const themeName = m => THEMES[cur][m];
const PROMPTS = {
  en:['What is God calling you towards this year?','Who has shown you love this week?','What forgiveness are you thankful for?','What gives you hope today?','Where have you seen God be faithful?','What brought you peace today?','What did God give you strength to face?','How did you find rest this week?','What lesson are you grateful to have learned?','What undeserved blessing did you receive?','Name three things you are thankful for today.','What has filled you with joy this year?'],
  es:['¿Hacia dónde te está llamando Dios este año?','¿Quién te ha mostrado amor esta semana?','¿Qué perdón agradeces hoy?','¿Qué te da esperanza hoy?','¿Dónde has visto la fidelidad de Dios?','¿Qué te trajo paz hoy?','¿Qué te dio Dios fuerzas para enfrentar?','¿Cómo encontraste descanso esta semana?','¿Qué lección agradeces haber aprendido?','¿Qué bendición inmerecida recibiste?','Nombra tres cosas por las que das gracias hoy.','¿Qué te ha llenado de alegría este año?'],
  fr:['Vers quoi Dieu t’appelle-t-il cette année ?','Qui t’a montré de l’amour cette semaine ?','Quel pardon te remplit de gratitude ?','Qu’est-ce qui te donne de l’espérance aujourd’hui ?','Où as-tu vu la fidélité de Dieu ?','Qu’est-ce qui t’a apporté la paix aujourd’hui ?','Qu’est-ce que Dieu t’a donné la force d’affronter ?','Comment as-tu trouvé du repos cette semaine ?','Quelle leçon te réjouis-tu d’avoir apprise ?','Quelle bénédiction imméritée as-tu reçue ?','Cite trois choses pour lesquelles tu rends grâce aujourd’hui.','Qu’est-ce qui t’a rempli de joie cette année ?']};
export const promptFor = m => PROMPTS[cur][m];

// Figures from Scripture (avatars), in the same order as FIG in content.js
const FIGS = {
  en:['Noah','Moses','David','Daniel','Peter','Paul','Sarah','Miriam','Deborah','Ruth','Esther','Mary'],
  es:['Noé','Moisés','David','Daniel','Pedro','Pablo','Sara','Miriam','Débora','Rut','Ester','María'],
  fr:['Noé','Moïse','David','Daniel','Pierre','Paul','Sara','Miriam','Débora','Ruth','Esther','Marie']};
export const figName = i => FIGS[cur][i] || FIGS.en[i] || '';

// Ambience themes: [name, sound, Bible reference]
const AMBS = {
  en:{ forest:['Forest','Leaves and soft wind','Psalm 96:12'], waters:['Still Waters','Gently rushing stream','Psalm 23:2'], rain:['Gentle Rain','Steady light rain','Isaiah 55:10'], shore:['Galilee Shore','Slow waves on the shore','Mark 4:39'], garden:['Garden','Birdsong and breeze','Matthew 6:26'], hearth:['Hearth','Crackling fire','Psalm 119:105'], night:['Starlit Night','Crickets and night wind','Psalm 8:3-4'] },
  es:{ forest:['Bosque','Hojas y viento suave','Salmos 96:12'], waters:['Aguas tranquilas','Arroyo que corre suave','Salmos 23:2'], rain:['Lluvia suave','Lluvia ligera y constante','Isaías 55:10'], shore:['Orilla de Galilea','Olas lentas en la orilla','Marcos 4:39'], garden:['Jardín','Cantos de pájaros y brisa','Mateo 6:26'], hearth:['Hogar','Fuego que crepita','Salmos 119:105'], night:['Noche estrellada','Grillos y viento nocturno','Salmos 8:3-4'] },
  fr:{ forest:['Forêt','Feuilles et vent léger','Psaume 96:12'], waters:['Eaux paisibles','Ruisseau qui coule doucement','Psaume 23:2'], rain:['Pluie douce','Pluie fine et régulière','Ésaïe 55:10'], shore:['Rivage de Galilée','Vagues lentes sur le rivage','Marc 4:39'], garden:['Jardin','Chants d’oiseaux et brise','Matthieu 6:26'], hearth:['Coin du feu','Feu qui crépite','Psaume 119:105'], night:['Nuit étoilée','Grillons et vent de nuit','Psaume 8:3-4'] }};
export const ambName = k => (AMBS[cur][k] || AMBS.en.forest)[0];
export const ambSnd = k => (AMBS[cur][k] || AMBS.en.forest)[1];
export const ambNod = k => (AMBS[cur][k] || AMBS.en.forest)[2];

// Journal word stickers (new stickers use the member's language; saved ones keep their words)
const WORDS = { es:{ Thankful:'Gracias', Blessed:'Bendición', Joy:'Gozo', Amen:'Amén' }, fr:{ Thankful:'Merci', Blessed:'Béni', Joy:'Joie', Amen:'Amen' } };
export const wordName = w => (cur !== 'en' && WORDS[cur][w]) || w;

// Book names, used only if a verse's translated reference is missing
const BOOKS = { es:{ Psalm:'Salmos', Proverbs:'Proverbios', Isaiah:'Isaías', Matthew:'Mateo', Mark:'Marcos', Luke:'Lucas', John:'Juan', Romans:'Romanos' }, fr:{ Psalm:'Psaume', Proverbs:'Proverbes', Isaiah:'Ésaïe', Matthew:'Matthieu', Mark:'Marc', Luke:'Luc', John:'Jean', Romans:'Romains' } };
export const refFor = ref => { if (cur === 'en') return ref; const m = String(ref).match(/^(.+?) (\d.*)$/); return m && BOOKS[cur][m[1]] ? BOOKS[cur][m[1]] + ' ' + m[2] : ref; };

const DICT = { es:{}, fr:{} };
const add = (en, es, fr) => { DICT.es[en] = es; DICT.fr[en] = fr; };

// ---- welcome and sign up ----
add('A place for gratitude, Scripture and prayer', 'Un lugar para la gratitud, la Escritura y la oración', 'Un lieu pour la gratitude, l’Écriture et la prière');
add('Read today’s verse, give thanks with others and keep a private journal with God.', 'Lee el versículo del día, da gracias junto a otros y lleva un diario privado con Dios.', 'Lis le verset du jour, rends grâce avec d’autres et tiens un journal privé avec Dieu.');
add('Get started', 'Empezar', 'Commencer');
add('I already have an account', 'Ya tengo una cuenta', 'J’ai déjà un compte');
add('Reactivate my profile', 'Reactivar mi perfil', 'Réactiver mon profil');
add('Language', 'Idioma', 'Langue');
add('Language: {name}', 'Idioma: {name}', 'Langue : {name}');
add('About you', 'Sobre ti', 'À propos de toi');
add('Your name shows on the prayers and thanks you share as yourself. We never ask about church or denomination.', 'Tu nombre aparece en las oraciones y agradecimientos que compartes con tu nombre. Nunca preguntamos por tu iglesia ni tu denominación.', 'Ton nom apparaît sur les prières et les remerciements que tu partages en ton nom. Nous ne demandons jamais ton Église ni ta dénomination.');
add('Display name', 'Nombre visible', 'Nom affiché');
add('Your first name', 'Tu nombre', 'Ton prénom');
add('Email', 'Correo electrónico', 'E-mail');
add('you@example.com', 'tu@ejemplo.com', 'toi@exemple.fr');
add('Password', 'Contraseña', 'Mot de passe');
add('At least 8 characters', 'Al menos 8 caracteres', 'Au moins 8 caractères');
add('Phone number', 'Teléfono', 'Téléphone');
add('(optional)', '(opcional)', '(facultatif)');
add('Back', 'Atrás', 'Retour');
add('Continue', 'Continuar', 'Continuer');
add('Your picture', 'Tu imagen', 'Ta photo');
add('Upload a photo, or choose a figure from Scripture.', 'Sube una foto o elige un personaje de la Escritura.', 'Ajoute une photo ou choisis un personnage de l’Écriture.');
add('Change photo', 'Cambiar foto', 'Changer de photo');
add('Upload a photo', 'Subir una foto', 'Ajouter une photo');
add('Your photo', 'Tu foto', 'Ta photo');
add('Your photo is selected.', 'Tu foto está seleccionada.', 'Ta photo est choisie.');
add('Your ambience', 'Tu ambiente', 'Ton ambiance');
add('A soothing sound and a matching landscape that carries through the whole app. You can change it any time.', 'Un sonido relajante y un paisaje a juego que te acompañan en toda la app. Puedes cambiarlo cuando quieras.', 'Un son apaisant et un paysage assorti qui t’accompagnent dans toute l’application. Tu peux le changer quand tu veux.');
add('Preview sound', 'Escuchar el sonido', 'Écouter le son');
add('Tap to preview.', 'Toca para escucharlo.', 'Touche pour l’écouter.');
add('A daily nudge', 'Un recordatorio diario', 'Un petit rappel chaque jour');
add('Pick a moment and we’ll send a gentle reminder to give thanks. You can change it or switch it off any time in Settings.', 'Elige un momento y te enviaremos un suave recordatorio para dar gracias. Puedes cambiarlo o desactivarlo cuando quieras en Ajustes.', 'Choisis un moment et nous t’enverrons un doux rappel pour rendre grâce. Tu peux le changer ou le désactiver à tout moment dans les Réglages.');
add('Morning', 'Mañana', 'Matin');
add('Afternoon', 'Tarde', 'Après-midi');
add('Evening', 'Noche', 'Soir');
add('Any time', 'Cualquier hora', 'N’importe quand');
add('this morning', 'esta mañana', 'ce matin');
add('this afternoon', 'esta tarde', 'cet après-midi');
add('this evening', 'esta noche', 'ce soir');
add('No reminder for now. Pick a moment above, or carry on without one.', 'Sin recordatorio por ahora. Elige un momento arriba o continúa sin él.', 'Pas de rappel pour l’instant. Choisis un moment ci-dessus, ou continue sans rappel.');
add('Turn on reminder', 'Activar recordatorio', 'Activer le rappel');
add('Not now', 'Ahora no', 'Pas maintenant');
add('Turning on…', 'Activando…', 'Activation…');
add('All set. See you {when} at {time}', 'Listo. Nos vemos {when} a las {time}', 'C’est prêt. À {when}, {time}');
add('Okay. You can turn it on later in Settings.', 'De acuerdo. Puedes activarlo más tarde en Ajustes.', 'D’accord. Tu pourras l’activer plus tard dans les Réglages.');
add('No problem. You can set it later in Settings.', 'No pasa nada. Puedes configurarlo más tarde en Ajustes.', 'Pas de souci. Tu pourras le régler plus tard dans les Réglages.');
add('Reminder saved', 'Recordatorio guardado', 'Rappel enregistré');
add('Got it', 'Entendido', 'Compris');
add('Our community', 'Nuestra comunidad', 'Notre communauté');
add('A few things to know about how sharing works here.', 'Algunas cosas que debes saber sobre cómo se comparte aquí.', 'Quelques points à savoir sur le partage ici.');
add('Gratitude that stays', 'Gratitud que permanece', 'Une gratitude qui reste');
add('Your thanks stay on the Gratitude wall for everyone to see.', 'Tus agradecimientos se quedan en el muro de gratitud para que todos los vean.', 'Tes remerciements restent sur le mur de gratitude, visibles par tous.');
add('Prayers for 90 days', 'Oraciones durante 90 días', 'Des prières pendant 90 jours');
add('Prayer requests stay on the wall for 90 days, then disappear.', 'Las peticiones de oración permanecen en el muro 90 días y luego desaparecen.', 'Les demandes de prière restent sur le mur 90 jours, puis disparaissent.');
add('Your journal is yours', 'Tu diario es tuyo', 'Ton journal t’appartient');
add('Only you can ever see your Journal.', 'Solo tú puedes ver tu Diario.', 'Toi seul peux voir ton Journal.');
add('I accept the community rules, terms and privacy policy.', 'Acepto las normas de la comunidad, las condiciones y la política de privacidad.', 'J’accepte les règles de la communauté, les conditions et la politique de confidentialité.');
add('Sign out and start again', 'Cerrar sesión y empezar de nuevo', 'Se déconnecter et recommencer');
add('Enter the app', 'Entrar en la app', 'Entrer dans l’application');
add('Creating your space…', 'Creando tu espacio…', 'Création de ton espace…');
add('Check your email', 'Revisa tu correo', 'Vérifie tes e-mails');
add('We sent a link to {email}. Tap it to confirm your account, then come back and sign in.', 'Enviamos un enlace a {email}. Tócalo para confirmar tu cuenta y luego vuelve para iniciar sesión.', 'Nous avons envoyé un lien à {email}. Touche-le pour confirmer ton compte, puis reviens te connecter.');
add('Could not save your profile', 'No se pudo guardar tu perfil', 'Impossible d’enregistrer ton profil');
add('Welcome, {name}', 'Bienvenido, {name}', 'Bienvenue, {name}');
add('Welcome back', 'Bienvenido de nuevo', 'Bon retour');
add('Welcome back, {name}', 'Qué bueno verte, {name}', 'Bon retour, {name}');
add('Sign in', 'Iniciar sesión', 'Se connecter');
add('Forgot your password?', '¿Olvidaste tu contraseña?', 'Mot de passe oublié ?');
add('Reset your password', 'Restablece tu contraseña', 'Réinitialise ton mot de passe');
add('Type your email and we will send you a link to choose a new password.', 'Escribe tu correo y te enviaremos un enlace para elegir una nueva contraseña.', 'Saisis ton e-mail et nous t’enverrons un lien pour choisir un nouveau mot de passe.');
add('Send link', 'Enviar enlace', 'Envoyer le lien');
add('That link has expired or was already used. Send yourself a new one below, and open only the newest email.', 'Ese enlace ha caducado o ya se usó. Pide uno nuevo aquí abajo y abre solo el correo más reciente.', 'Ce lien a expiré ou a déjà été utilisé. Demande-en un nouveau ci-dessous et ouvre seulement l’e-mail le plus récent.');
add('If that email has an account, a reset link is on its way.', 'Si ese correo tiene una cuenta, el enlace ya va en camino.', 'Si cet e-mail a un compte, un lien est en route.');
add('Done', 'Listo', 'Terminé');
add('Choose a new password', 'Elige una nueva contraseña', 'Choisis un nouveau mot de passe');
add('New password', 'Nueva contraseña', 'Nouveau mot de passe');
add('Save password', 'Guardar contraseña', 'Enregistrer le mot de passe');
add('Please use at least 8 characters.', 'Usa al menos 8 caracteres.', 'Utilise au moins 8 caractères.');
add('Password updated', 'Contraseña actualizada', 'Mot de passe mis à jour');
add('Show password', 'Mostrar contraseña', 'Afficher le mot de passe');
add('Hide password', 'Ocultar contraseña', 'Masquer le mot de passe');
add('Almost ready', 'Casi listo', 'Presque prêt');

// ---- errors ----
add('Something went wrong', 'Algo salió mal', 'Un problème est survenu');
add('That email and password do not match. Please try again.', 'El correo y la contraseña no coinciden. Inténtalo de nuevo.', 'Cet e-mail et ce mot de passe ne correspondent pas. Réessaie.');
add('This email already has an account. Tap "I already have an account" to sign in.', 'Este correo ya tiene una cuenta. Toca "Ya tengo una cuenta" para iniciar sesión.', 'Cet e-mail a déjà un compte. Touche « J’ai déjà un compte » pour te connecter.');
add('Please choose a password of at least 8 characters.', 'Elige una contraseña de al menos 8 caracteres.', 'Choisis un mot de passe d’au moins 8 caractères.');
add('You seem to be offline. Please check your connection.', 'Parece que no tienes conexión. Revisa tu internet.', 'Tu sembles hors ligne. Vérifie ta connexion.');
add('Please confirm your email first. Check your inbox for our message.', 'Primero confirma tu correo. Busca nuestro mensaje en tu bandeja de entrada.', 'Confirme d’abord ton e-mail. Cherche notre message dans ta boîte de réception.');
add('Too many tries just now. Please wait a few minutes.', 'Demasiados intentos. Espera unos minutos.', 'Trop de tentatives. Patiente quelques minutes.');
add('Please wait…', 'Un momento…', 'Un instant…');
add('You are offline. Changes will need a connection.', 'Sin conexión. Los cambios necesitan internet.', 'Tu es hors ligne. Les changements nécessitent une connexion.');

// ---- app shell, home and prayer ----
add('Journal', 'Diario', 'Journal');
add('Home', 'Inicio', 'Accueil');
add('Prayer', 'Oración', 'Prière');
add('Settings', 'Ajustes', 'Réglages');
add('Play ambience', 'Reproducir ambiente', 'Lancer l’ambiance');
add('Pause ambience', 'Pausar ambiente', 'Mettre l’ambiance en pause');
add('Add a prayer', 'Pedir oración', 'Demander la prière');
add('Give thanks', 'Dar gracias', 'Rendre grâce');
add('Theme of the month · {month}', 'Tema del mes · {month}', 'Thème du mois · {month}');
add('Verse for {date}', 'Versículo del {date}', 'Verset du {date}');
add('Loading today’s verse…', 'Cargando el versículo de hoy…', 'Chargement du verset du jour…');
add('Share', 'Compartir', 'Partager');
add('Love this verse', 'Me encanta este versículo', 'J’aime ce verset');
add('You love this verse. Thank you', 'Te encanta este versículo. Gracias', 'Tu aimes ce verset. Merci');
add('Gratitude wall', 'Muro de gratitud', 'Mur de gratitude');
add('Clears on {date}', 'Se vacía el {date}', 'Se vide le {date}');
add('Loading…', 'Cargando…', 'Chargement…');
add('Be the first to give thanks. Tap “Give thanks” below.', 'Sé el primero en dar gracias. Toca “Dar gracias” abajo.', 'Sois le premier à rendre grâce. Touche « Rendre grâce » ci-dessous.');
add('Scripture: {bible} (public domain)', 'Escritura: {bible} (dominio público)', 'Écriture : {bible} (domaine public)');
add('Anonymous', 'Anónimo', 'Anonyme');
add('Anonymous (you)', 'Anónimo (tú)', 'Anonyme (toi)');
add('Member', 'Miembro', 'Membre');
add('{n} days left', 'Quedan {n} días', 'Encore {n} jours');
add('1 day left', 'Queda 1 día', 'Encore 1 jour');
add('{n} prayed', '{n} oraron', '{n} ont prié');
add('just now', 'ahora mismo', 'à l’instant');
add('{n} min ago', 'hace {n} min', 'il y a {n} min');
add('{n}h ago', 'hace {n} h', 'il y a {n} h');
add('yesterday', 'ayer', 'hier');
add('{n} days ago', 'hace {n} días', 'il y a {n} jours');
add('Need someone to pray with you?', '¿Necesitas que alguien ore contigo?', 'Besoin que quelqu’un prie avec toi ?');
add('Ask for personal prayer and our team will contact you.', 'Pide oración personal y nuestro equipo se pondrá en contacto contigo.', 'Demande une prière personnelle et notre équipe te contactera.');
add('Request personal prayer', 'Pedir oración personal', 'Demander une prière personnelle');
add('Prayer wall', 'Muro de oración', 'Mur de prière');
add('Hide prayers I’ve already prayed for', 'Ocultar las oraciones por las que ya oré', 'Masquer les prières pour lesquelles j’ai déjà prié');
add('No requests right now. Tap “Add a prayer” to ask for prayer.', 'No hay peticiones por ahora. Toca “Pedir oración” para pedir que oren por ti.', 'Aucune demande pour l’instant. Touche « Demander la prière » pour qu’on prie pour toi.');
add('You have prayed for this. Thank you', 'Ya oraste por esto. Gracias', 'Tu as prié pour cela. Merci');
add('Thank you for praying', 'Gracias por orar', 'Merci d’avoir prié');

// ---- composing ----
add('Your request stays on the wall for 90 days.', 'Tu petición permanece en el muro 90 días.', 'Ta demande reste sur le mur 90 jours.');
add('{month}’s theme is {theme}.', 'El tema de {month} es {theme}.', 'Le thème de {month} : {theme}.');
add('What can we pray for?', '¿Por qué podemos orar?', 'Pour quoi pouvons-nous prier ?');
add('I am grateful for…', 'Doy gracias por…', 'Je suis reconnaissant pour…');
add('Post anonymously', 'Publicar de forma anónima', 'Publier anonymement');
add('Cancel', 'Cancelar', 'Annuler');
add('Post prayer', 'Publicar oración', 'Publier la prière');
add('Share gratitude', 'Compartir gratitud', 'Partager ma gratitude');
add('Sharing…', 'Compartiendo…', 'Partage…');
add('Your request is on the wall for 90 days', 'Tu petición estará en el muro 90 días', 'Ta demande est sur le mur pour 90 jours');
add('Thank you for sharing', 'Gracias por compartir', 'Merci pour ton partage');
add('Personal prayer', 'Oración personal', 'Prière personnelle');
add('Our team reads every request and will contact you on WhatsApp, usually within 48 hours.', 'Nuestro equipo lee cada petición y se pondrá en contacto contigo por WhatsApp, normalmente en 48 horas.', 'Notre équipe lit chaque demande et te contactera sur WhatsApp, en général sous 48 heures.');
add('Your name', 'Tu nombre', 'Ton nom');
add('WhatsApp number', 'Número de WhatsApp', 'Numéro WhatsApp');
add('What would you like prayer for?', '¿Por qué te gustaría que oremos?', 'Pour quoi aimerais-tu que l’on prie ?');
add('Best time to contact you', 'Mejor momento para contactarte', 'Meilleur moment pour te contacter');
add('I agree to be contacted on WhatsApp. My number is deleted once my request is closed.', 'Acepto que me contacten por WhatsApp. Mi número se borra cuando se cierra mi petición.', 'J’accepte d’être contacté sur WhatsApp. Mon numéro est supprimé une fois ma demande close.');
add('Send request', 'Enviar petición', 'Envoyer la demande');
add('Sending…', 'Enviando…', 'Envoi…');
add('Request received', 'Petición recibida', 'Demande reçue');
add('Thank you, {name}. Our team has your request and will contact you on WhatsApp, usually within 48 hours.', 'Gracias, {name}. Nuestro equipo tiene tu petición y se pondrá en contacto contigo por WhatsApp, normalmente en 48 horas.', 'Merci, {name}. Notre équipe a reçu ta demande et te contactera sur WhatsApp, en général sous 48 heures.');

// ---- sharing the verse ----
add('Share today’s verse', 'Compartir el versículo de hoy', 'Partager le verset du jour');
add('Picture', 'Imagen', 'Image');
add('Copy text', 'Copiar texto', 'Copier le texte');
add('Making your picture…', 'Creando tu imagen…', 'Création de ton image…');
add('Tap again to share', 'Toca otra vez para compartir', 'Touche encore pour partager');
add('Could not make the picture. Please try again.', 'No se pudo crear la imagen. Inténtalo de nuevo.', 'Impossible de créer l’image. Réessaie.');
add('Picture saved. You can post it anywhere.', 'Imagen guardada. Puedes publicarla donde quieras.', 'Image enregistrée. Tu peux la publier où tu veux.');
add('Copied, ready to paste', 'Copiado, listo para pegar', 'Copié, prêt à coller');
add('Copy is blocked here', 'Aquí no se puede copiar', 'La copie est bloquée ici');
add('Sharing is not available on this browser', 'Este navegador no permite compartir', 'Le partage n’est pas disponible sur ce navigateur');

// ---- journal ----
add('Today', 'Hoy', 'Aujourd’hui');
add('Page', 'Página', 'Page');
add('History', 'Historial', 'Historique');
add('Opening your journal…', 'Abriendo tu diario…', 'Ouverture de ton journal…');
add('Private: only you can see your Journal.', 'Privado: solo tú puedes ver tu Diario.', 'Privé : toi seul peux voir ton Journal.');
add('Journal entry', 'Entrada del diario', 'Page du journal');
add('Write freely what is in your heart today…', 'Escribe con libertad lo que hay en tu corazón hoy…', 'Écris librement ce qu’il y a dans ton cœur aujourd’hui…');
add('Share via…', 'Compartir…', 'Partager…');
add('Export journal', 'Exportar diario', 'Exporter le journal');
add('Saving…', 'Guardando…', 'Enregistrement…');
add('Saved to your account', 'Guardado en tu cuenta', 'Enregistré sur ton compte');
add('Not saved yet. Check your connection.', 'Aún no se ha guardado. Revisa tu conexión.', 'Pas encore enregistré. Vérifie ta connexion.');
add('Remove sticker', 'Quitar pegatina', 'Retirer l’autocollant');
add('Tap a sticker to add it, drag to move', 'Toca una pegatina para añadirla y arrástrala para moverla', 'Touche un autocollant pour l’ajouter, fais-le glisser pour le déplacer');
add('Tap a sticker on the page, then drag it to move', 'Toca una pegatina en la página y luego arrástrala para moverla', 'Touche un autocollant sur la page, puis fais-le glisser pour le déplacer');
add('Sticker', 'Pegatina', 'Autocollant');
add('Previous month', 'Mes anterior', 'Mois précédent');
add('Next month', 'Mes siguiente', 'Mois suivant');
add('Search your journal', 'Busca en tu diario', 'Chercher dans ton journal');
add('A word or a name', 'Una palabra o un nombre', 'Un mot ou un nom');
add('Stickers only', 'Solo pegatinas', 'Autocollants seulement');
add('No entries yet. Your pages will gather here.', 'Aún no hay entradas. Tus páginas se irán reuniendo aquí.', 'Pas encore de pages. Elles se rassembleront ici.');
add('Write something first, then share it', 'Escribe algo primero y luego compártelo', 'Écris d’abord quelque chose, puis partage-le');
add('(Your journal is empty)', '(Tu diario está vacío)', '(Ton journal est vide)');
add('My {app} journal', 'Mi diario de {app}', 'Mon journal {app}');
add('Your journal was downloaded as a text file', 'Tu diario se descargó como archivo de texto', 'Ton journal a été téléchargé en fichier texte');

// ---- reminders ----
add('Remind me at', 'Recordarme a las', 'Me rappeler à');
add('Earlier', 'Más temprano', 'Plus tôt');
add('Later', 'Más tarde', 'Plus tard');
add('How to add it', 'Cómo añadirla', 'Comment l’ajouter');
add('Turn on notifications on this phone', 'Activar notificaciones en este teléfono', 'Activer les notifications sur ce téléphone');
add('Remind me to give thanks', 'Recordarme dar gracias', 'Me rappeler de rendre grâce');
add('Every day at {time}', 'Todos los días a las {time}', 'Chaque jour à {time}');
add('Reminders are off', 'Los recordatorios están desactivados', 'Les rappels sont désactivés');
add('Daily reminder', 'Recordatorio diario', 'Rappel quotidien');
add('Reminder on: {time}', 'Recordatorio activado: {time}', 'Rappel activé : {time}');
add('Reminders switched off', 'Recordatorios desactivados', 'Rappels désactivés');
add('Notifications are on for this phone', 'Las notificaciones están activadas en este teléfono', 'Les notifications sont activées sur ce téléphone');
add('On iPhone, reminders work once the app is on your Home Screen. Add it, open it from there, then turn on notifications in Settings.', 'En iPhone, los recordatorios funcionan cuando la app está en tu pantalla de inicio. Añádela, ábrela desde ahí y activa las notificaciones en Ajustes.', 'Sur iPhone, les rappels fonctionnent quand l’application est sur ton écran d’accueil. Ajoute-la, ouvre-la depuis là, puis active les notifications dans les Réglages.');
add('Notifications are blocked for this app. You can allow them in your phone’s settings.', 'Las notificaciones están bloqueadas para esta app. Puedes permitirlas en los ajustes de tu teléfono.', 'Les notifications sont bloquées pour cette application. Tu peux les autoriser dans les réglages de ton téléphone.');
add('This browser cannot show notifications. Try Chrome on Android, or add the app to your iPhone Home Screen.', 'Este navegador no puede mostrar notificaciones. Prueba Chrome en Android o añade la app a la pantalla de inicio de tu iPhone.', 'Ce navigateur ne peut pas afficher de notifications. Essaie Chrome sur Android, ou ajoute l’application à l’écran d’accueil de ton iPhone.');
add('We could not turn on notifications just now. Please try again in a minute.', 'No pudimos activar las notificaciones ahora. Inténtalo de nuevo en un minuto.', 'Impossible d’activer les notifications pour l’instant. Réessaie dans une minute.');

// ---- settings ----
add('Play or pause', 'Reproducir o pausar', 'Lecture ou pause');
add('Volume', 'Volumen', 'Volume');
add('Add to<br>home screen', 'Añadir a la<br>pantalla de inicio', 'Ajouter à<br>l’écran d’accueil');
add('Ambience theme', 'Ambiente', 'Ambiance');
add('Profile', 'Perfil', 'Profil');
add('Phone', 'Teléfono', 'Téléphone');
add('Optional', 'Opcional', 'Facultatif');
add('Change picture', 'Cambiar imagen', 'Changer d’image');
add('Photo or avatar', 'Foto o avatar', 'Photo ou avatar');
add('Export my journal', 'Exportar mi diario', 'Exporter mon journal');
add('All entries as a text file', 'Todas las entradas en un archivo de texto', 'Toutes les pages dans un fichier texte');
add('About and community rules', 'Acerca de y normas de la comunidad', 'À propos et règles de la communauté');
add('Sign out', 'Cerrar sesión', 'Se déconnecter');
add('Deactivate profile', 'Desactivar perfil', 'Désactiver le profil');
add('Name updated', 'Nombre actualizado', 'Nom mis à jour');
add('Phone updated', 'Teléfono actualizado', 'Téléphone mis à jour');
add('Photo updated', 'Foto actualizada', 'Photo mise à jour');
add('Picture updated', 'Imagen actualizada', 'Image mise à jour');
add('Sound is not available in this browser', 'El sonido no está disponible en este navegador', 'Le son n’est pas disponible sur ce navigateur');
add('Add to home screen', 'Añadir a la pantalla de inicio', 'Ajouter à l’écran d’accueil');
add('<ol class="steps-list"><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button (a square with an arrow). If you can’t see it, tap <b>•••</b> first.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li></ol>',
  '<ol class="steps-list"><li>Abre esta página en <b>Safari</b>.</li><li>Toca el botón <b>Compartir</b> (un cuadrado con una flecha). Si no lo ves, toca primero <b>•••</b>.</li><li>Desliza hacia abajo y toca <b>Agregar a inicio</b>.</li><li>Toca <b>Agregar</b>.</li></ol>',
  '<ol class="steps-list"><li>Ouvre cette page dans <b>Safari</b>.</li><li>Touche le bouton <b>Partager</b> (un carré avec une flèche). Si tu ne le vois pas, touche d’abord <b>•••</b>.</li><li>Fais défiler et touche <b>Sur l’écran d’accueil</b>.</li><li>Touche <b>Ajouter</b>.</li></ol>');
add('<ol class="steps-list"><li>Open your browser menu (the three dots).</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Tap <b>Install</b> or <b>Add</b>.</li></ol>',
  '<ol class="steps-list"><li>Abre el menú del navegador (los tres puntos).</li><li>Toca <b>Instalar aplicación</b> o <b>Añadir a pantalla de inicio</b>.</li><li>Toca <b>Instalar</b> o <b>Añadir</b>.</li></ol>',
  '<ol class="steps-list"><li>Ouvre le menu du navigateur (les trois points).</li><li>Touche <b>Installer l’application</b> ou <b>Ajouter à l’écran d’accueil</b>.</li><li>Touche <b>Installer</b> ou <b>Ajouter</b>.</li></ol>');
add('The app then opens full screen from its own icon, just like any other app.', 'La app se abrirá a pantalla completa desde su propio icono, como cualquier otra app.', 'L’application s’ouvre alors en plein écran depuis sa propre icône, comme toute autre application.');
add('About', 'Acerca de', 'À propos');
add('A daily place for gratitude, Scripture and shared prayer.', 'Un lugar diario para la gratitud, la Escritura y la oración compartida.', 'Un lieu quotidien pour la gratitude, l’Écriture et la prière partagée.');
add('Community rules.', 'Normas de la comunidad.', 'Règles de la communauté.');
add('Be kind and keep posts about gratitude and prayer. Gratitude posts stay on the wall and prayer requests last 90 days. Our team removes posts that are unkind or unsafe.', 'Sé amable y publica sobre gratitud y oración. Las publicaciones de gratitud se quedan en el muro y las peticiones de oración duran 90 días. Nuestro equipo quita las publicaciones poco amables o inseguras.', 'Sois bienveillant et partage autour de la gratitude et de la prière. Les messages de gratitude restent sur le mur et les demandes de prière durent 90 jours. Notre équipe retire les publications blessantes ou dangereuses.');
add('Your privacy.', 'Tu privacidad.', 'Ta vie privée.');
add('Your Journal is private and kept for good: only you can read it. Anonymous posts hide your name and picture from other members. Your WhatsApp number is only used to answer your personal prayer request and is deleted once it is closed.', 'Tu Diario es privado y se guarda para siempre: solo tú puedes leerlo. Las publicaciones anónimas ocultan tu nombre e imagen a los demás miembros. Tu número de WhatsApp solo se usa para responder a tu petición de oración personal y se borra cuando se cierra.', 'Ton Journal est privé et conservé pour toujours : toi seul peux le lire. Les publications anonymes cachent ton nom et ta photo aux autres membres. Ton numéro WhatsApp sert uniquement à répondre à ta demande de prière personnelle et il est supprimé une fois la demande close.');
add('Scripture quotations are from the {bible}, which is in the public domain. Ambience sounds are generated by your phone.', 'Las citas bíblicas son de la {bible}, que es de dominio público. Los sonidos de ambiente los genera tu teléfono.', 'Les citations bibliques proviennent de la {bible}, qui est dans le domaine public. Les sons d’ambiance sont générés par ton téléphone.');
add('Close', 'Cerrar', 'Fermer');
add('Deactivate your profile?', '¿Desactivar tu perfil?', 'Désactiver ton profil ?');
add('Your profile and posts are hidden from others. Your Journal is kept, and you can come back any time.', 'Tu perfil y tus publicaciones se ocultan a los demás. Tu Diario se conserva y puedes volver cuando quieras.', 'Ton profil et tes publications sont cachés aux autres. Ton Journal est conservé et tu peux revenir quand tu veux.');
add('Deactivate', 'Desactivar', 'Désactiver');
add('Read more', 'Leer más', 'Lire la suite');
// Report a post, hide a member, delete account, legal pages (Google Play)
add('More options', 'Más opciones', 'Plus d’options');
add('This post', 'Esta publicación', 'Cette publication');
add('This prayer', 'Esta oración', 'Cette prière');
add('Report this post', 'Reportar esta publicación', 'Signaler cette publication');
add('Hide posts from this member', 'Ocultar las publicaciones de este miembro', 'Masquer les publications de ce membre');
add('Why are you reporting it? Our team will look at it. The member is not told who reported it.', '¿Por qué la reportas? Nuestro equipo la revisará. Al miembro no se le dice quién la reportó.', 'Pourquoi la signales-tu ? Notre équipe va l’examiner. Le membre ne saura pas qui l’a signalée.');
add('Unkind or offensive', 'Poco amable u ofensiva', 'Blessante ou offensante');
add('Spam or advertising', 'Spam o publicidad', 'Spam ou publicité');
add('Not about gratitude or prayer', 'No trata de gratitud ni de oración', 'Sans rapport avec la gratitude ou la prière');
add('Someone may be in danger', 'Alguien podría estar en peligro', 'Quelqu’un est peut-être en danger');
add('Something else', 'Otro motivo', 'Autre chose');
add('Anything else we should know?', '¿Algo más que debamos saber?', 'Autre chose à nous dire ?');
add('If someone is in immediate danger, please call your local emergency number.', 'Si alguien está en peligro inmediato, llama al número de emergencias de tu país.', 'Si quelqu’un est en danger immédiat, appelle le numéro d’urgence de ton pays.');
add('Send report', 'Enviar reporte', 'Envoyer le signalement');
add('Thank you. Our team will look at it. The post is now hidden for you.', 'Gracias. Nuestro equipo la revisará. Ya no verás esta publicación.', 'Merci. Notre équipe va l’examiner. Cette publication est maintenant masquée pour toi.');
add('Hide posts from this member?', '¿Ocultar las publicaciones de este miembro?', 'Masquer les publications de ce membre ?');
add('You won’t see their gratitude or prayers any more, including anonymous ones. They won’t be told. You can undo this in Settings.', 'Ya no verás su gratitud ni sus oraciones, tampoco las anónimas. Esa persona no recibirá ningún aviso. Puedes deshacerlo en Ajustes.', 'Tu ne verras plus sa gratitude ni ses prières, même anonymes. Cette personne ne sera pas prévenue. Tu peux annuler cela dans les Réglages.');
add('Hide their posts', 'Ocultar sus publicaciones', 'Masquer ses publications');
add('Done. You won’t see their posts any more.', 'Listo. Ya no verás sus publicaciones.', 'C’est fait. Tu ne verras plus ses publications.');
add('Hidden members', 'Miembros ocultos', 'Membres masqués');
add('You don’t see posts from these members.', 'No ves las publicaciones de estos miembros.', 'Tu ne vois pas les publications de ces membres.');
add('A member who posted anonymously', 'Un miembro que publicó de forma anónima', 'Un membre qui a publié anonymement');
add('Show again', 'Volver a mostrar', 'Afficher à nouveau');
add('You haven’t hidden anyone.', 'No has ocultado a nadie.', 'Tu n’as masqué personne.');
add('Their posts will show again', 'Sus publicaciones se volverán a mostrar', 'Ses publications s’afficheront à nouveau');
add('Delete account', 'Eliminar cuenta', 'Supprimer le compte');
add('Delete your account?', '¿Eliminar tu cuenta?', 'Supprimer ton compte ?');
add('This deletes your profile, your gratitude and prayer posts, your personal prayer requests and your whole Journal for good. It can’t be undone.', 'Esto elimina para siempre tu perfil, tus publicaciones de gratitud y oración, tus peticiones de oración personal y todo tu Diario. No se puede deshacer.', 'Cela supprime définitivement ton profil, tes publications de gratitude et de prière, tes demandes de prière personnelle et tout ton Journal. C’est irréversible.');
add('Only need a break? You can deactivate your profile instead and come back later.', '¿Solo necesitas un descanso? Puedes desactivar tu perfil y volver más tarde.', 'Besoin d’une pause seulement ? Tu peux plutôt désactiver ton profil et revenir plus tard.');
add('Want to keep your Journal? Export it first.', '¿Quieres conservar tu Diario? Expórtalo primero.', 'Tu veux garder ton Journal ? Exporte-le d’abord.');
add('Type your password to confirm', 'Escribe tu contraseña para confirmar', 'Saisis ton mot de passe pour confirmer');
add('Please type your password.', 'Escribe tu contraseña.', 'Saisis ton mot de passe.');
add('Delete my account', 'Eliminar mi cuenta', 'Supprimer mon compte');
add('Deleting…', 'Eliminando…', 'Suppression…');
add('Your account has been deleted', 'Tu cuenta ha sido eliminada', 'Ton compte a été supprimé');
add('Thank you for the gratitude you shared here. God bless you.', 'Gracias por la gratitud que compartiste aquí. Dios te bendiga.', 'Merci pour la gratitude que tu as partagée ici. Que Dieu te bénisse.');
add('Community guidelines and terms', 'Normas de la comunidad y condiciones', 'Règles de la communauté et conditions');
add('Privacy policy', 'Política de privacidad', 'Politique de confidentialité');
// "Our team" account: badge, videos and GIFs
add('Our team', 'Nuestro equipo', 'Notre équipe');
add('Posting as', 'Publicas como', 'Tu publies en tant que');
add('Add a video or GIF', 'Añadir un video o GIF', 'Ajouter une vidéo ou un GIF');
add('Up to 30 seconds. Big clips are made smaller for you (5 MB at most).', 'Hasta 30 segundos. Los clips grandes se reducen por ti (5 MB como máximo).', 'Jusqu’à 30 secondes. Les clips lourds sont allégés pour toi (5 Mo au maximum).');
add('Getting your clip ready…', 'Preparando tu clip…', 'Préparation de ton clip…');
add('{s} seconds · it will be made smaller when you share (keep this screen open)', '{s} segundos · se reducirá al compartirlo (deja esta pantalla abierta)', '{s} secondes · il sera allégé au moment de partager (garde cet écran ouvert)');
add('{s} seconds', '{s} segundos', '{s} secondes');
add('Remove clip', 'Quitar clip', 'Retirer le clip');
add('This clip could not be used. Please try another one.', 'No se pudo usar este clip. Prueba con otro.', 'Ce clip n’a pas pu être utilisé. Essaie avec un autre.');
add('Making the clip smaller… {n}%', 'Reduciendo el clip… {n}%', 'Allègement du clip… {n} %');
add('Uploading…', 'Subiendo…', 'Envoi…');
add('The clip is still bigger than 5 MB. Please choose a shorter clip.', 'El clip sigue pesando más de 5 MB. Elige un clip más corto.', 'Le clip fait encore plus de 5 Mo. Choisis un clip plus court.');
add('Videos can’t be added right now: storage is almost full, or this account is not our team account.', 'Ahora no se pueden añadir videos: el espacio está casi lleno o esta cuenta no es la de nuestro equipo.', 'Impossible d’ajouter une vidéo pour l’instant : l’espace est presque plein, ou ce compte n’est pas celui de notre équipe.');
add('Please choose a video or a GIF.', 'Elige un video o un GIF.', 'Choisis une vidéo ou un GIF.');
add('This video can’t be opened here. Please try another one (MP4 works best).', 'Este video no se puede abrir aquí. Prueba con otro (MP4 funciona mejor).', 'Cette vidéo ne s’ouvre pas ici. Essaie avec une autre (le MP4 marche le mieux).');
add('Please trim the clip to 30 seconds or less, then try again.', 'Recorta el clip a 30 segundos o menos y vuelve a intentarlo.', 'Coupe le clip à 30 secondes ou moins, puis réessaie.');
add('This clip is bigger than 5 MB and this browser can’t make it smaller. Please choose a shorter clip.', 'Este clip pesa más de 5 MB y este navegador no puede reducirlo. Elige un clip más corto.', 'Ce clip fait plus de 5 Mo et ce navigateur ne peut pas l’alléger. Choisis un clip plus court.');
add('Please choose an MP4 video.', 'Elige un video MP4.', 'Choisis une vidéo MP4.');
add('This GIF is bigger than 5 MB. Please choose a smaller one.', 'Este GIF pesa más de 5 MB. Elige uno más pequeño.', 'Ce GIF fait plus de 5 Mo. Choisis-en un plus léger.');
add('The clip could not be played to make it smaller. Please tap Share again.', 'No se pudo reproducir el clip para reducirlo. Toca Compartir otra vez.', 'Le clip n’a pas pu être lu pour l’alléger. Touche Partager à nouveau.');
add('The clip could not be made smaller on this phone. Please choose a shorter clip.', 'No se pudo reducir el clip en este teléfono. Elige un clip más corto.', 'Le clip n’a pas pu être allégé sur ce téléphone. Choisis un clip plus court.');
add('Only our team can add videos.', 'Solo nuestro equipo puede añadir videos.', 'Seule notre équipe peut ajouter des vidéos.');
add('Add a photo, video or GIF', 'Añadir una foto, un video o un GIF', 'Ajouter une photo, une vidéo ou un GIF');
add('Videos up to 30 seconds. Big photos and clips are made smaller for you.', 'Videos de hasta 30 segundos. Las fotos y clips grandes se reducen por ti.', 'Vidéos jusqu’à 30 secondes. Les grosses photos et vidéos sont allégées pour toi.');
add('Please choose a photo, a video or a GIF.', 'Elige una foto, un video o un GIF.', 'Choisis une photo, une vidéo ou un GIF.');
add('This photo can’t be opened here. Please choose a JPG or PNG photo.', 'Esta foto no se puede abrir aquí. Elige una foto JPG o PNG.', 'Cette photo ne s’ouvre pas ici. Choisis une photo JPG ou PNG.');
add('This photo is too big. Please choose a smaller one.', 'Esta foto es demasiado grande. Elige una más pequeña.', 'Cette photo est trop lourde. Choisis-en une plus légère.');
