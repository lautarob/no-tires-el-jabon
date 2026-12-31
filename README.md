# No tires el jabón

Juego 3D en primera persona para el celular. Vas trotando por un vestuario lleno de espuma con el jabón resbalando de una mano a la otra. Atrás viene Cacho Bíceps, un fisicoculturista en toalla y ojotas que quiere tu jabón.

**Jugar: https://lautarob.github.io/no-tires-el-jabon/**

<img src="docs/captura.png" width="520" alt="A la izquierda, dos manos llevan el jabón por el pasillo mojado del vestuario. A la derecha, Cacho posa mientras se acerca">

## Cómo se juega

- Deslizá el dedo para mover las manos y que el jabón no se vaya de costado. Cada paso lo empuja un poco. En la compu: el mouse o las flechas.
- Al pisar espuma o chocar con alguien, el jabón salta: llevá las manos al círculo donde va a caer.
- Si se te cae, mirás para atrás y ahí viene Cacho. Después volvés a mirar adelante: tocá el jabón (o la barra espaciadora) antes de que llegue a la rejilla. Tenés tres.
- Parado, Cacho se acerca; corriendo sin caídas, se aleja. Cuanto más cerca está, más cargoso se pone. Si te alcanza, abrazo transpirado y esponja.
- Si llegás a la meta, ducha feliz.

En Opciones se elige dificultad (120, 170 o 230 metros), modo Práctica, música, voz de Cacho, tono de piel y gráficos (Auto, Baja, Media, Ultra). Auto ajusta según los cuadros por segundo; en celulares llega hasta Media.

## Música y sonido

- **Música original**, generada con Web Audio en `js/music.js`: un ostinato grave de dos notas que aprieta cuando Cacho se acerca y un himno de diva house con piano, cuerdas, palmas y voces sintetizadas. Suenan mezclados, o se elige uno solo.
- **Efectos** de [Freesound](https://freesound.org), todos CC0. El detalle de cada archivo, con autor y enlace, está en [`assets/sfx/CREDITOS.md`](assets/sfx/CREDITOS.md). Autores: SpliceSound, CorneRoose, profquad, ken788, Mega-X-stream, AardsReal, mattfinarelli, jodybruchon, mrickey13, nebulasnails, DARTEKZ_GAMEZ, bodallasfan888, Mickael_Leroi, majorasflask, Nox_Sound, AVstudent, vestibule-door, erikwitha_k y Robo9418. El eco del vestuario y el latigazo de la toalla se sintetizan.
- **Voz de Cacho**: frases y risas grabadas en `assets/voz/`, generadas con [Chatterbox Multilingual](https://github.com/resemble-ai/chatterbox) (MIT). El acento rioplatense sale de una referencia del corpus [Crowdsourced high-quality Argentinian Spanish](https://www.openslr.org/61), de Google (CC BY-SA 4.0), con el tono bajado para que no sea la voz de nadie. Es una voz sintética. Las risas son grabaciones CC0 de Freesound, casi todas pasadas a esa voz; el detalle está en [`assets/voz/CREDITOS.md`](assets/voz/CREDITOS.md).

## Arte 3D

| Qué | De dónde | Licencia |
| --- | --- | --- |
| Cuerpos, manos, pieles, ojos, dientes, pelo y cejas | [MakeHuman](http://www.makehumancommunity.org/) / [MPFB](https://static.makehumancommunity.org/mpfb.html), con medidas propias | CC0 |
| Carrera y caminata | [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu/), tomas 07_01, 09_06 y 35_17, en la [versión BVH](https://github.com/una-dinosauria/cmu-mocap) | Uso libre |
| Iluminación | [Newman Locker Room](https://polyhaven.com/a/newman_locker_room), de Poly Haven | CC0 |
| Tela de toalla | [Terry Cloth](https://polyhaven.com/a/terry_cloth), de Poly Haven | CC0 |
| Azulejos, piso y espuma | [Tiles132A](https://ambientcg.com/view?id=Tiles132A), [Tiles133A](https://ambientcg.com/view?id=Tiles133A), [Tiles142](https://ambientcg.com/view?id=Tiles142) y [Foam003](https://ambientcg.com/view?id=Foam003), de ambientCG | CC0 |
| Toallas, ojotas, bigote, vincha, esponja, vestuario, jabón, bola de espejos, vapor y agua | Hechos para el juego | Del proyecto |

Los datos de movimiento se obtuvieron de mocap.cs.cmu.edu, base creada con fondos de la NSF EIA-0196217. Los personajes son inventados y no representan a nadie.

Motor: [Three.js](https://threejs.org) (MIT), empaquetado en `vendor/`.

## Desarrollo

El juego no tiene build ni dependencias.

```sh
npm start      # http://127.0.0.1:8080
npm test
npm run bump   # antes de publicar, si cambió el JS o el CSS
```

- `js/engine.js` tiene las reglas, sin dibujo ni sonido. `js/world.js` y `js/world/` son el mundo 3D. `js/audio.js` maneja efectos, eco y voz.
- `scripts/three-entry.js` lista lo que se usa de Three.js y el comando para regenerar `vendor/`.
- `scripts/voces/` genera las voces. Si cambia una frase de Cacho, hay que volver a generarla: el test avisa cuál falta.
- `scripts/modelos/` son los scripts de Blender 5.3 con MPFB 2.0.18 que arman los personajes. Esperan los originales en `/tmp/jabon`.

Cada push a `main` se publica en GitHub Pages.

## Límites conocidos

- Los personajes se ven realistas para un navegador, pero no son fotorrealistas: la piel no simula la luz que la atraviesa, el pelo es una malla y la toalla sigue a las piernas sin física de tela.
- Calidad Ultra pide un celular de gama alta.
- Si la carga tarda o el celular corta los gráficos, el juego ofrece reintentar o entrar con gráficos livianos.
- Safari de iPhone no permite vibración desde la web.
