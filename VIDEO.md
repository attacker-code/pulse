# Video del demo — kit completo (sin hablar inglés)

Tres opciones. **Recomiendo la A**: no hablas, el video se explica con texto en pantalla en inglés. Los jueces ven productos en mute todo el tiempo.

| Opción | Qué necesitas | Dificultad |
|---|---|---|
| **A. Sin voz + texto en pantalla (recomendada)** | OBS/Loom + CapCut | Baja |
| **B. Voz en inglés con TTS** | Lo anterior + ElevenLabs (gratis) | Media |
| **C. Voz en español + subtítulos en inglés** | Lo anterior + subtítulos | Alta |

Duración objetivo: **90 segundos**.

---

## Antes de grabar (5 minutos)

1. Abre Chrome en **https://pulse-markets.fly.dev**, ventana 1440×900, zoom 100%, sin bookmarks.
2. Phantom en **Devnet**, wallet conectada y con **≥ 5 mUSDC + SOL**.
3. Haz una compra de prueba y un claim para confirmar que todo responde.
4. Cierra pestañas y notificaciones. Usa un perfil limpio si puedes.
5. Comprueba la hora UTC: las rondas cierran en :00, :15, :30 y :45.

---

## Guion de tomas (Opción A)

| Tiempo | Qué haces en pantalla | Texto en inglés (overlay) |
|---|---|---|
| 0:00–0:08 | Homepage, ronda en vivo con countdown | **Prediction markets, every 15 minutes.** |
| 0:08–0:20 | Señala con el mouse el strike, el countdown y YES/NO | **A new SOL market every quarter hour.** |
| 0:20–0:35 | Pide fondos (+25), compra 1 mUSDC YES, aprueba en Phantom, aparece la posición | **One click. Real quote. Settles on-chain.** |
| 0:35–0:50 | Scroll a “Why short-dated markets need it”, resalta `L(t) = L₀·√(T−t)` | **Short-dated markets need the pm-AMM.** |
| 0:50–1:10 | Abre una ronda ya liquidada, muestra `SETTLEMENT $… · candle …`, clic en “verify candle” y “resolve tx” | **Settled by a 1-minute candle close. Verify it yourself.** |
| 1:10–1:20 | Scroll a “Recent rounds” y “Leaderboard” | **96 markets a day. Volume indexed from chain.** |
| 1:20–1:30 | End card con logo y URL | **Pulse — the market closes every 15 minutes.**<br>pulse-markets.fly.dev |

**Truco para la toma de liquidación:** empieza a grabar **2–3 minutos antes** de un cuarto de hora, muestra la ronda, y deja correr hasta que se resuelva. En CapCut acelera la espera (8×–16×) y listo. Si no quieres esperar, graba una ronda **ya resuelta**: muestra el panel de settlement igual.

---

## Opción B — voz en inglés con TTS (ElevenLabs, gratis)

Pega este texto en ElevenLabs (voz “Adam” o “Rachel”, estabilidad 50%) y descarga el MP3:

```
Prediction markets only close when the news happens. Perp traders live in
fifteen-minute horizons. Pulse closes the gap: a new SOL market every quarter
hour. Buy YES or NO with one click. A pre-trade simulation shows the exact
fill. At expiry, the winner is the close of a one-minute candle, published
with the transaction, so anyone can verify it. Liquidity comes from the
pm-AMM, whose losses stay uniform in price and time, which is what makes a
fifteen-minute market viable at all. Ninety-six markets a day, settled
on-chain. Pulse. The market closes every fifteen minutes.
```

Duración aproximada: 55–65 s. Deja 20 s de música al principio y al final.

---

## Montaje en CapCut (10 minutos)

1. Nuevo proyecto → importa las tomas.
2. Recorta: deja solo los momentos útiles (sin esperas).
3. **Texto**: añade cada overlay de la tabla, fuente blanca, fondo negro semitransparente, 2–3 s cada uno.
4. **Música**: “Cinematic / Technology” de la librería de CapCut, volumen 20–30%.
5. Si usaste TTS: importa el MP3 y sincroniza; activa **Auto captions** para subtítulos.
6. Exporta **1080p, 30 fps, MP4**.

---

## Subida y submit

1. Súbelo a YouTube como **Unlisted** (no privado).
2. Copia el enlace.
3. Pégalo en el paso de links del submit del hackathon.
4. Verifica que se vea sin iniciar sesión (pruébalo en incógnito).

---

## Checklist final

- [ ] Se ve la compra completa (faucet → buy → posición)
- [ ] Se ve una liquidación con su vela y su tx
- [ ] Se lee “pm-AMM” y `L(t)=L₀·√(T−t)`
- [ ] Se ve la URL al final
- [ ] Sin datos personales, sin otras pestañas, sin notificaciones
- [ ] 90 s (±15 s), 1080p, audio levels correctos
