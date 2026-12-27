# Ziemia w świetle Księżyca

Obracany model 3D Ziemi odwzorowujący zdjęcie z misji Artemis II. Działa jako aplikacja na Androida i jako zwykła strona w przeglądarce z WebGL 2.

| Jak na zdjęciu | Bez chmur | Europa |
| --- | --- | --- |
| <img src="docs/chmury.jpg" width="260" alt="Ziemia w ujęciu ze zdjęcia Artemis II, z chmurami"> | <img src="docs/bez-chmur.jpg" width="260" alt="Afryka po wyłączeniu chmur"> | <img src="docs/europa.jpg" width="260" alt="Europa z chmurami i światłami miast"> |

| Dzień i oś czasu | Księżyc | Stacja ISS |
| --- | --- | --- |
| <img src="docs/dzien-i-noc.jpg" width="260" alt="Europa w czerwcowe południe, z otwartą osią czasu"> | <img src="docs/ksiezyc.jpg" width="260" alt="Księżyc w obecnej fazie"> | <img src="docs/iss.jpg" width="260" alt="Orbita i położenie stacji ISS"> |

- **Dzień i noc**: Słońce stoi tam, gdzie jest naprawdę o wybranej godzinie.
- **Oś czasu**: data od 1900 do 2100 i godzina, ręcznie albo odtwarzane; zmieniają Słońce, fazę Księżyca i (kilka dni wokół dzisiaj) położenie ISS.
- **Chmury**: ruchome (płyną zgodnie z głównymi pasami wiatrów, ruch jest umowny), aktualne z satelitów albo wyłączone.
- **Księżyc**: w obecnej fazie; stuknięcie przenosi do niego i z powrotem.
- **Miejsca**: dotknięcie globusa pokazuje kraj, miasto lub morze; jest też wyszukiwarka.
- **ISS**: położenie i orbita stacji na żywo (na zrzucie położenie przykładowe).

Aktualne chmury i ISS potrzebują internetu, reszta działa bez niego.

## Instalacja przez Obtainium

Otwórz na telefonie: [dodaj Ziemię do Obtainium](https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/ljarka/earth),
albo w Obtainium wybierz „Dodaj aplikację” i wklej `https://github.com/ljarka/earth`. Potrzebny jest Android 8 lub nowszy.

## Wydania

Zmień numer w pliku [VERSION](VERSION) (np. `0.2.0`) i wprowadź go na `main`. [Release](.github/workflows/release.yml) zbuduje podpisany APK, a potem utworzy tag i wydanie na GitHubie, które Obtainium sam znajdzie. Nie twórz tagów ani wydań ręcznie. Gdy budowanie się nie uda, wprowadź poprawkę i uruchom je ponownie: Actions → Release → Run workflow.

### Pierwsze wydanie: klucz podpisu

Aktualizacje muszą być podpisane tym samym kluczem. Zrób go raz na swoim komputerze i **zachowaj kopię pliku i hasła**:

```bash
keytool -genkeypair -keystore ~/earth-release.jks -alias earth -keyalg RSA -keysize 4096 -validity 10000
base64 < ~/earth-release.jks | gh secret set EARTH_KEYSTORE_BASE64 --repo ljarka/earth
gh secret set EARTH_KEYSTORE_PASSWORD --repo ljarka/earth
gh secret set EARTH_KEY_ALIAS --repo ljarka/earth --body earth
gh secret set EARTH_KEY_PASSWORD --repo ljarka/earth
```

Potem uruchom Actions → Release → Run workflow.

## Uruchomienie

Aplikacja (JDK 21 i Android SDK 37): `./gradlew installDebug`.

Strona:

```
python3 -m http.server 8000
```

i otwórz `http://localhost:8000`. Samo otwarcie `index.html` z dysku nie wystarczy, bo przeglądarka zablokuje wczytywanie tekstur.

## Pliki

- `app/`: aplikacja na Androida, która pokazuje tę samą stronę z zasobów wewnątrz APK
- `js/globe.js`, `js/shaders.js`: kula, atmosfera, zorza i sierp Słońca (WebGL 2)
- `js/main.js`: gesty, widoki kontynentów, dobór rozdzielczości do szybkości telefonu
- `js/astro.js`, `js/iss.js`: położenie Słońca, faza Księżyca i orbita ISS
- `js/clock.js`: czas pokazywany na globusie
- `js/places.js`, `data/places.json`: kraje, morza i miasta z polskimi nazwami
- `js/live.js`: dane z internetu; w aplikacji pobiera je `LiveData.kt`
- `js/overlay.js`: znaczniki na globusie
- `js/sky.js`: gwiazdy i Wenus w położeniach odczytanych ze zdjęcia
- `textures/`: sześć ścian mapy sześciennej w rozmiarach 512, 1024 i 2048 px (rzut równokątny); pliki `clouds-*` to warstwa samych chmur, `lights-*` światła miast, `moon-*` Księżyc

## Źródła obrazu

- Chmury nad Atlantykiem, Afryką i wschodem Ameryki Południowej oraz Sahara: zdjęcie NASA art002e000192 (załoga Artemis II), odszumione i przeniesione na kulę
- Pozostałe chmury, lądy i oceany: [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0, przez three.js) oraz NASA Blue Marble, przetworzone kolorystycznie. Chmury z map nie pochodzą z chwili zrobienia zdjęcia.
- Księżyc: mapa NASA z three.js. Granice, morza i miasta: [Natural Earth](https://www.naturalearthdata.com) (domena publiczna)
- Aktualne chmury: [live-cloud-maps](https://github.com/matteason/live-cloud-maps), contains modified EUMETSAT data. Orbita ISS: [wheretheiss.at](https://wheretheiss.at)
