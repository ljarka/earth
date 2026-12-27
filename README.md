# Ziemia w świetle Księżyca

Obracany model 3D Ziemi odwzorowujący zdjęcie z misji Artemis II. Działa w przeglądarce (Chrome na Androidzie i inne z WebGL 2), bez bibliotek i bez kroku budowania.

## Uruchomienie

```
python3 -m http.server 8000
```

i otwórz `http://localhost:8000`. Samo otwarcie `index.html` z dysku nie wystarczy, bo przeglądarka zablokuje wczytywanie tekstur.

## Pliki

- `js/globe.js`, `js/shaders.js`: kula, atmosfera, zorza i sierp Słońca (WebGL 2)
- `js/main.js`: gesty, widoki kontynentów, dobór rozdzielczości do szybkości telefonu
- `js/sky.js`: gwiazdy i Wenus w położeniach odczytanych ze zdjęcia
- `textures/`: sześć ścian mapy sześciennej w rozmiarach 512, 1024 i 2048 px (rzut równokątny)

## Źródła obrazu

- Atlantyk, Afryka i wschód Ameryki Południowej: zdjęcie NASA art002e000192 (załoga Artemis II), odszumione i przeniesione na kulę
- Pozostała część globu: [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0, przez three.js) oraz NASA Blue Marble, przetworzone kolorystycznie. Chmury w tej części nie pochodzą z chwili zrobienia zdjęcia.
