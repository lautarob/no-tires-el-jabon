# No tires el jabón

Juego de ritmo en 3D para el celular. Vas trotando por un vestuario lleno de espuma mientras el jabón te salta de una mano a la otra al compás de la música. Atrás viene Cacho Bíceps, un fisicoculturista en toalla y ojotas que quiere tu jabón.

**Jugar: https://lautarob.github.io/no-tires-el-jabon/**

<img src="docs/captura.png" width="260" alt="Una partida: el jugador en toalla corre por el vestuario con el jabón en el aire">

## Cómo se juega

- Tocá la mitad izquierda o derecha de la pantalla cuando el jabón llega a esa mano. El anillo se cierra justo en ese momento. En la compu: `F` y `J`, o las flechas.
- Si se te resbala, tocá el lado donde quedó antes de que se vaya por la rejilla. Tenés tres jabones.
- Cada resbalón acerca a Cacho y cada acierto lo aleja. Si te alcanza, se queda con el jabón.
- Si llegás al final de la canción, ducha feliz.

Se elige dificultad, duración, tono de piel del jugador, cámara (desde atrás o de frente) y gráficos (Auto, Baja, Media, Ultra). Auto arranca en Media y ajusta según los cuadros por segundo. El modo Práctica no te elimina.

## Música

Buscador de [Audius](https://audius.co), un mp3 propio, el tema del juego o música de otra app marcando el pulso con toques. Ningún modo pide cuenta.

- **Audius.** Sus [API Terms](https://audius.co/legal/api-terms) dan licencia para crear apps con su catálogo y no excluyen los juegos. La [Open Music License](http://audius.org/open-music-license.pdf) permite usar y transmitir las canciones sin regalías, y Audius [aclara](https://blog.audius.co/posts/audius-terms-of-service-update) que cubre juegos. El audio queda en memoria durante la sesión y nunca se guarda. No se muestran temas pagos, privados ni con acceso restringido.
- **Spotify y Deezer no se usan**: sus términos prohíben usarlos en juegos.
- **Temas incluidos**, de [ccMixter](https://ccmixter.org) con licencia [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), recodificados a 128 kbps: [Urbana-Metronica (wooh-yeah mix)](https://ccmixter.org/files/jlbrock44/33345) de spinningmerkaba, [Toronto Is My Beat](https://ccmixter.org/files/Whitewolf225/60181) de Whitewolf y [Admiral funk](https://ccmixter.org/files/sparky/64447) de sparky.

## Arte 3D

| Qué | De dónde | Licencia |
| --- | --- | --- |
| Cuerpos, pieles, ojos, dientes, pelo y cejas | [MakeHuman](http://www.makehumancommunity.org/) / [MPFB](https://static.makehumancommunity.org/mpfb.html), con medidas propias | CC0 |
| Carrera y caminata | [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu/), tomas 07_01, 09_06 y 35_17, en la [versión BVH](https://github.com/una-dinosauria/cmu-mocap) | Uso libre |
| Iluminación | [Newman Locker Room](https://polyhaven.com/a/newman_locker_room), de Poly Haven | CC0 |
| Tela de toalla | [Terry Cloth](https://polyhaven.com/a/terry_cloth), de Poly Haven | CC0 |
| Azulejos, piso y espuma | [Tiles132A](https://ambientcg.com/view?id=Tiles132A), [Tiles133A](https://ambientcg.com/view?id=Tiles133A), [Tiles142](https://ambientcg.com/view?id=Tiles142) y [Foam003](https://ambientcg.com/view?id=Foam003), de ambientCG | CC0 |
| Toallas, ojotas, bigote, vincha, vestuario, jabón, vapor y agua | Hechos para el juego | Del proyecto |

Los datos de movimiento se obtuvieron de mocap.cs.cmu.edu, base creada con fondos de la NSF EIA-0196217. Los personajes son inventados y no representan a nadie.

Motor: [Three.js](https://threejs.org) (MIT), empaquetado en `vendor/`.

## Desarrollo

El juego no tiene build ni dependencias.

```sh
npm start      # http://127.0.0.1:8080
npm test
npm run bump   # antes de publicar, si cambió el JS o el CSS
```

- `js/engine.js` tiene las reglas, sin dibujo ni sonido. `js/world.js` y `js/world/` son el mundo 3D.
- `scripts/three-entry.js` lista lo que se usa de Three.js y el comando para regenerar `vendor/`.
- `scripts/modelos/` son los scripts de Blender 5.3 con MPFB 2.0.18 que arman los personajes. Esperan los originales en `/tmp/jabon`.

Cada push a `main` se publica en GitHub Pages.

## Límites conocidos

- Los personajes se ven realistas para un navegador, pero no son fotorrealistas: la piel no simula la luz que la atraviesa, el pelo es una malla y la toalla sigue a las piernas sin física de tela.
- Calidad Ultra pide un celular de gama alta.
- Safari de iPhone no permite vibración desde la web.
- Audius es un catálogo de artistas independientes. Una canción pesa cerca de 10 MB, así que conviene wifi.
- Si la canción no tiene percusión clara o cambia de tempo, el pulso detectado puede salir corrido.
