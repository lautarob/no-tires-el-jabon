// Lo que dicen Cacho Bíceps y el relator del vestuario. Humor de baño y gimnasio.
export const TAUNTS = ['far', 'mid', 'close', 'top'];
export const CACHO = ['start', ...TAUNTS, 'hug', 'caught'];

/** Qué tan cargoso está según los metros que le faltan para alcanzarte. */
export const tierAt = (gap) => (gap > 7 ? 'far' : gap > 4.4 ? 'mid' : gap > 2 ? 'close' : 'top');

/** Archivo de voz de una frase: sin tildes ni signos, con guiones. */
export const voiceFile = (text) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

// Risas de villano para el medio de la persecución.
export const LAUGHS = ['¡Mua ja ja ja!', '¡Jo jo jo jo!', 'Je, je, je, je...', '¡Ja, ja, ja, ja, ja!', '¡Juaaa ja ja ja!', 'Jeee, je, je... ¡ja ja!'];

export const PHRASES = {
  start: [
    'Buenas. Vengo por el jabón',
    'Tres días tirando con desodorante. Se terminó',
    '¿Ese es de glicerina? Me muero',
    'Permiso, inspección de higiene',
    'Olí coco desde la sala de pesas',
    'Me ducho seis veces por día. Me faltan dos',
    'Mi bigote pide espuma y pide YA',
  ],
  // Cacho se pone más cargoso cuanto más cerca está.
  far: [
    'Acá vengo, papá, soltá ese Rexona',
    'Te huelo desde el vestuario de al lado',
    'Ese jabón me llama por mi nombre',
    'Se te cayó. Lo olí desde acá',
    'Mirá cómo troto, y eso que hice piernas',
    'Andá tranquilo, que yo caliento bíceps',
    'Con ese olor espantás hasta a las cucarachas',
    'Tu chivo tiene eco, ¿sabías?',
    'Guardame un poquito de espuma, che',
  ],
  mid: [
    'Ese jabón es mío, flaco',
    'Un cachito de jabón, no seas rata',
    'Te cambio el jabón por medio alfajor',
    'Mi axila izquierda ya presentó una queja',
    'Hoy no te salva ni el Rexona',
    'Ya siento la glicerina en el bigote',
    '¿Lo soltás solo o te hago una planilla?',
    'Mirá este bíceps: pide jabón a gritos',
    'Aflojá el paso, que se me vence el talco',
    'Che, ¿ese olor sos vos o el sifón?',
  ],
  close: [
    'Tres pasos más y te presto mi sobaco',
    'Dame el jabón que tengo el sobaco en estado de emergencia',
    'Estoy a dos ojotas de distancia',
    'Tranqui, hoy traje esponja nueva',
    'No lo pises, que lo gasto yo',
    'Dale, soltalo, que se me enfría la ducha',
    'Ya te leo la etiqueta del champú',
    'Transpiro de la emoción. Y de tres días',
    'Vos poné el jabón, yo pongo el olor',
    'Te sigo por el olor, ni miro el camino',
  ],
  top: [
    '¿Sentís ese bigote? Soy yo',
    'Gracias por esperarme, campeón',
    '¡Eso! Dejalo en el piso, que ya llego',
    '¡Ya está, papá! ¡Largá el jabón!',
    'Respirá hondo: ese soy yo sin desodorante',
    'Tengo el sobaco abierto y no es un bar',
    'Un pasito más y te bautizo con chivo',
    'Aflojá, que ya te estoy goteando encima',
    'Hola, vecino. ¿Me alcanzás el jabón?',
  ],
  hug: [
    'Vení, abrazo de campeón. Tres días sin ducha',
    'Quedate quieto que te paso la esponja',
    '¿Sentís? Es natural, sin conservantes',
    'Abrazo transpirado, cortesía de la casa',
    'Respirá hondo, que es aroma a esfuerzo',
    'Ahora olemos los dos igual, hermano',
    'Te falta fregado atrás de la oreja',
  ],
  caught: [
    '¡Mío! Voy a brillar como pava nueva',
    'Gracias, lo voy a cuidar como a mi bigote',
    'Jabón recuperado. La humanidad respira',
    'Lo voy a usar hasta en las cejas',
    'Te dejo la jabonera de recuerdo',
    'Vení el jueves que te presto el talco',
  ],
  perfect: [
    'Manos de cirujano recién bañado',
    'El jabón ni se enteró de que voló',
    'Atajada de arquero en final del mundo',
    'Tenés más agarre que abrojo',
    'Eso no lo enseña ningún profe',
    'Impecable, como baño de estreno',
    'El jabón pidió quedarse a vivir',
    'Equilibrista matriculado',
    'Ni una burbuja fuera de lugar',
    '¿Eso son manos o dos jaboneras?',
  ],
  combo: [
    'Racha con aroma a limón',
    'El vestuario entero soltó las mancuernas',
    'Ya podés pedir laburo en un circo',
    'Tanta espuma no se veía desde el carnaval',
    'Cacho está anotando tu técnica',
    'Sos el crack de la jabonera',
    'Que alguien avise al noticiero',
    'Esto ya es deporte olímpico',
  ],
  slip: [
    '¡Patinó como perro en piso encerado!',
    'El jabón presentó la renuncia',
    'Manos de manteca, línea premium',
    'Voló, rebotó y no dejó dirección',
    'Ese jabón tenía otros planes',
    'Dedos en modo aceite de girasol',
    'Se escapó más rápido que vos del cardio',
    'Plaf. Sonido oficial de la tragedia',
    'Fue lindo mientras duró el agarre',
  ],
  grab: [
    'Rescatado, con pelusa y todo',
    'Soplalo tres veces y queda nuevo',
    'Regla de los cinco segundos: aprobada',
    'Trae un pelo ajeno, pero sirve',
    'Volvió. Medio peludo, pero volvió',
    '¡Salvado! La rejilla hace puchero',
    'Recuperaste el jabón, la dignidad después vemos',
  ],
  drain: [
    'Se fue a vivir con las medias perdidas',
    'La rejilla también quería bañarse',
    'Chau, jabón. Saludos al caño',
    'Ahora las cañerías huelen mejor que vos',
    'Glu, glu. Sacá otro del bolso',
    'El plomero te lo va a agradecer',
  ],
  over: [
    'Sin jabón no hay paraíso, solo olor',
    'La rejilla 3, vos 0',
    'Hoy te bañás con pura fe',
    'Volvés en bondi con aroma a chivo',
    'Te queda el sobrecito de champú del hotel',
    'Tu axila fue declarada zona de desastre',
    'Quedó más limpio el caño que vos',
  ],
  win: [
    'Bañado, perfumado y con jabón propio',
    'Olés a ropa tendida al sol',
    'Tu sobaco ya puede salir en público',
    'Hasta las cucarachas te aplauden',
    'Cacho llora abrazado a una mancuerna',
    'Salís tan limpio que rechinás',
    'Ducha completa y sin bajas que lamentar',
  ],
};

/** Reparte frases de una lista sin repetir hasta agotarla ni decir dos veces seguidas la misma. */
export class PhraseBag {
  constructor(lists, random = Math.random) {
    this.lists = lists;
    this.random = random;
    this.bags = {};
    this.last = null;
  }

  next(kind) {
    if (!this.bags[kind]?.length) {
      const bag = [...this.lists[kind]];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      if (bag.length > 1 && bag.at(-1) === this.last) bag.unshift(bag.pop());
      this.bags[kind] = bag;
    }
    this.last = this.bags[kind].pop();
    return this.last;
  }
}

// [grupo, importancia] de cada evento del motor. Lo que no está, no se comenta.
const REACTIONS = {
  hug: ['hug', 3],
  drain: ['drain', 3],
  slip: ['slip', 3],
  combo: ['combo', 2],
  grab: ['grab', 2],
  catch: ['perfect', 1],
};

/** Decide cuándo hablar: lo importante enseguida, lo demás cada tanto, para que se llegue a leer. */
export class Commentator {
  constructor(random = Math.random) {
    this.bag = new PhraseBag({ ...PHRASES, laugh: LAUGHS }, random);
    this.spokeAt = -Infinity;
  }

  /** Una frase de un grupo, sin esperar turno. */
  say(kind) {
    return { text: this.bag.next(kind), speaker: CACHO.includes(kind) ? 'cacho' : null };
  }

  /** Lo que grita Cacho a esa distancia. */
  taunt(gap, time) {
    this.spokeAt = time;
    return this.say(tierAt(gap));
  }

  laugh(time) {
    this.spokeAt = time;
    return { text: this.bag.next('laugh'), speaker: 'cacho' };
  }

  /** ¿Pasó un rato sin que hable nadie? */
  quietFor(time) {
    return time - this.spokeAt;
  }

  /** e: evento del motor; time: segundos. Devuelve { text, speaker } o null. */
  react(e, time) {
    const [kind, rank] = REACTIONS[e.type] ?? [];
    if (!kind || (e.type === 'catch' && !e.perfect)) return null;
    if (time - this.spokeAt < [0, 5, 1.6, 0][rank]) return null;
    this.spokeAt = time;
    return this.say(kind);
  }

  /** La frase de la pantalla final según cómo terminó. */
  final(reason) {
    return this.say({ caught: 'caught', drain: 'over', win: 'win' }[reason]);
  }
}
