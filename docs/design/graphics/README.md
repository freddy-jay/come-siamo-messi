# Elementi per i grafici

[Anteprima dei due temi](overview.png) · [16 PNG in scala 1:1](previews/) · [Prima e dopo](compare.png)

I conteggi nell'anteprima servono solo a verificare la resa grafica. Ogni SVG usa `currentColor`. Il simbolo dell'euro e la porta lasciano vedere lo sfondo. La moneta accetta anche un secondo tono facoltativo per i solchi.

Per ripetere le forme, inserire i gruppi una sola volta in un elemento SVG `<defs>` e richiamarli con `<use href="#…"/>`. Impostare `color` sul contenitore o sul singolo `use`. Un file caricato come `<img>` non eredita il colore della pagina.

| File | Gruppo | Telefono | Desktop |
| --- | --- | --- | --- |
| [coin.svg](coin.svg) | `coin-top` | 56 × 14 px | 72 × 18 px |
| | `coin-edge` | passo 4 px | passo 5 px |
| [person.svg](person.svg) | `person` | 15 × 21 px | 28 × 39 px |
| [house.svg](house.svg) | `house` | 26 × 26 px | 26 × 26 px |
| [receipt.svg](receipt.svg) | `receipt-edge` | 280 px, 20 moduli | 420 px, 30 moduli |

## Monete

Il file mostra una faccia e una fetta. Per una pila di N monete, disegnare N volte solo `coin-edge` con `y = 4 * i`, per i da N − 1 a 0. Disegnare `coin-top` una sola volta, per ultima. La faccia non aggiunge una moneta al conteggio. Le estremità delle fette si sovrappongono per evitare fessure. I PNG singoli mostrano 8 monete.

Il gruppo `fill` contiene la faccia. Il gruppo `edge` contiene il bordo e il solco. Per ottenere il tono delle anteprime, impostare sulla pila `--coin-line: color-mix(in srgb, currentColor 30%, var(--ink))`, dove `--ink` è il colore dell'inchiostro del tema. Senza `--coin-line` i solchi restano trasparenti.

Usare un'unità SVG per pixel nel contenitore della pila. Sul telefono la larghezza è 56 e l'altezza è `14 + 4 * N`. Sul desktop la larghezza è 72 e l'altezza è `18 + 5 * N`. Per mantenere intero il passo delle fette, applicare le trasformazioni seguenti solo sul desktop.

```svg
<g transform="translate(0 0.25) scale(1.285714286 1.25)">
  <use href="#coin-edge" y="4"/>
  <use href="#coin-edge" y="0"/>
</g>
<use href="#coin-top" transform="scale(1.285714286)"/>
```

## Persone e case

Conservare il `viewBox` di 20 × 28 per ogni persona e di 24 × 24 per ogni casa. Le 20 celle di una fila occupano 300 px sul telefono e 560 px sul desktop. Lo spazio attorno alla persona è già nella cella. Una casa rappresenta 10 famiglie.

## Scontrino

Il modulo di 14 × 8 px disegna il bordo superiore. Per una larghezza W da 280 a 420 px, usare `K = Math.round(W / 14)` copie a `x = 14 * i`, con i da 0 a K − 1. Scalare la fila intera in orizzontale di `W / (14 * K)`. Le piccole sovrapposizioni ai lati evitano fessure anche a larghezze intermedie. Ritagliare la fila alla larghezza W.

Per il bordo inferiore, riflettere la stessa fila con `translate(0 H) scale(1 -1)`, dove H è l'altezza dello scontrino. Unire i bordi con due rettangoli larghi 2 px a x = 0 e x = W − 2, da y = 3 a y = H − 3. Il centro resta libero per il testo in Roboto Mono. I PNG singoli usano altezze di 96 e 144 px.

## Colori e movimento

| Ruolo | Chiaro su #f2f7fc | Contrasto | Scuro su #17324d | Contrasto |
| --- | --- | --- | --- | --- |
| Risposta | #0066cc | 5,17:1 | #6aaaeb | 5,35:1 |
| Altri valori | #525252 | 7,25:1 | #a3a3a3 | 5,20:1 |
| Inchiostro | #1a1a1a | 16,15:1 | #f5f5f5 | 12,04:1 |

Gli SVG sono statici. Per l'animazione del grafico, rivelare la pila dal basso, le persone da sinistra una fila alla volta e lo scontrino dall'alto. Con `prefers-reduced-motion: reduce` mostrare subito il risultato completo.
