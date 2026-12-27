# Ziemia w świetle Księżyca

Obracany model 3D Ziemi odwzorowujący zdjęcie z misji Artemis II. Działa jako aplikacja na Androida (także bez internetu) i jako zwykła strona w przeglądarce z WebGL 2.

| Jak na zdjęciu | Bez chmur | Europa |
| --- | --- | --- |
| <img src="docs/chmury.jpg" width="260" alt="Ziemia w ujęciu ze zdjęcia Artemis II, z chmurami"> | <img src="docs/bez-chmur.jpg" width="260" alt="Afryka po wyłączeniu chmur"> | <img src="docs/europa.jpg" width="260" alt="Europa z chmurami i światłami miast"> |

Chmury płyną zgodnie z głównymi pasami wiatrów (ruch jest przyspieszony i umowny). Przycisk „Chmury” je wyłącza.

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
- `js/sky.js`: gwiazdy i Wenus w położeniach odczytanych ze zdjęcia
- `textures/`: sześć ścian mapy sześciennej w rozmiarach 512, 1024 i 2048 px (rzut równokątny); pliki `clouds-*` to osobna warstwa samych chmur

## Źródła obrazu

- Chmury nad Atlantykiem, Afryką i wschodem Ameryki Południowej oraz Sahara: zdjęcie NASA art002e000192 (załoga Artemis II), odszumione i przeniesione na kulę
- Pozostałe chmury, lądy i oceany: [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0, przez three.js) oraz NASA Blue Marble, przetworzone kolorystycznie. Chmury z map nie pochodzą z chwili zrobienia zdjęcia.
