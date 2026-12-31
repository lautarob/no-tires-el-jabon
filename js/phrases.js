// Lo que dicen Cacho Bíceps y el relator del vestuario. Humor de baño y gimnasio.
export const CACHO = ['start', 'near', 'caught'];

export const PHRASES = {
  start: [
    'Ese jabón es mío, flaco',
    'Hoy no te salva ni el Rexona',
    'Buenas. Vengo por el jabón',
    'Tres días tirando con desodorante. Se terminó',
    '¿Ese es de glicerina? Me muero',
    'Permiso, inspección de higiene',
    'Olí coco desde la sala de pesas',
    'Me ducho seis veces por día. Me faltan dos',
    'Mi bigote pide espuma y pide YA',
  ],
  near: [
    'Dame el jabón que tengo el sobaco en estado de emergencia',
    'Con ese olor espantás hasta a las cucarachas',
    'Ya huelo la espumita, campeón',
    'Estoy a dos ojotas de distancia',
    'Un cachito de jabón, no seas rata',
    'Mirá cómo troto, y eso que hice piernas',
    'Te cambio el jabón por medio alfajor',
    '¿Sentís ese bigote? Soy yo',
    'Mi axila izquierda ya presentó una queja',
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
    'Malabarista matriculado',
    'Ni una burbuja fuera de lugar',
    '¿Eso son manos o dos jaboneras?',
  ],
  combo: [
    'Racha con aroma a limón',
    'El vestuario entero soltó las mancuernas',
    'Ya podés pedir laburo en un circo',
    'Tanta espuma no se veía desde el carnaval',
    'Cacho está anotando tu técnica',
    'Sos el Messi de la jabonera',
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
  drain: ['drain', 3],
  near: ['near', 3],
  combo: ['combo', 3],
  slip: ['slip', 2],
  grab: ['grab', 2],
};

/** Decide cuándo hablar: lo importante enseguida, lo demás cada tanto, para que se llegue a leer. */
export class Commentator {
  constructor(random = Math.random) {
    this.bag = new PhraseBag(PHRASES, random);
    this.spokeAt = -Infinity;
    this.rank = 0;
  }

  /** Una frase de un grupo, sin esperar turno. */
  say(kind) {
    return { text: this.bag.next(kind), speaker: CACHO.includes(kind) ? 'cacho' : null };
  }

  /** e: evento del motor; time: segundos. Devuelve { text, speaker } o null. */
  react(e, time) {
    const [kind, rank] = e.type === 'judge' && e.kind === 'perfect' ? ['perfect', 1] : (REACTIONS[e.type] ?? []);
    if (!kind) return null;
    const wait = e.type === 'near' || e.type === 'drain' ? 0 : rank > this.rank ? 0.9 : [0, 5, 2.2, 1.6][rank];
    if (time - this.spokeAt < wait) return null;
    this.spokeAt = time;
    this.rank = rank;
    return this.say(kind);
  }

  /** La frase de la pantalla final según cómo terminó. */
  final(reason) {
    return this.say({ caught: 'caught', drain: 'over', win: 'win' }[reason]);
  }
}
