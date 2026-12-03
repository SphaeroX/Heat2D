# Materialbibliothek

> Wann lesen: bevor du Stoffwerte änderst oder ergänzt. **Generiert** aus `src/core/materials/materials.json` – nicht von Hand bearbeiten; aktualisieren mit `HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/core/materials/materials-doc.test.ts`.

69 Stoffe in 9 Kategorien, 91 Quellen. Konstante Stoffwerte (keine Temperaturabhängigkeit in v1) in SI: λ in W/(m·K), ρ in kg/m³, c_p in J/(kg·K), μ (dynamische Viskosität, nur Fluide, für die Strömung ab Task_13) in Pa·s, β (Wärmeausdehnungskoeffizient, nur Fluide, für den Auftrieb ab Task_14) in 1/K. Jeder Wert trägt eine Quelle mit Fundstelle (Spalte „Quellen“ verweist auf die nummerierte Liste unten; Fundstelle und Originalangabe stehen in der JSON-Datei). Emissionsgrade sind nur angegeben, wo eine Quelle sie nennt (für die Strahlung ab Task_16).

Regeln: nur Einzelwerte mit Quellenangabe, keine Normtabellen kopieren (DIN EN ISO 10456 u. a. sind kostenpflichtig); Herstellerdatenblätter und offene Datenbanken (NIST WebBook, Ioffe, EnergyPlus/ASHRAE, USDA Wood Handbook) bevorzugt, Engineering ToolBox nur als letzte Wahl. Werte gelten für den Gültigkeitsbereich der Spalte „Gültig für“ (Originaltext der Quelle, englisch).

## Metalle

| ID | Name | λ | ρ | c_p | ε | α_s | τ_s | Gültig für | Quellen |
|---|---|---|---|---|---|---|---|---|---|
| `copper` | Kupfer (rein, Cu-OFE) | 394 | 8940 | 394 | 0,07 | 0,18 | – | 20 °C, Cu ≥ 99.99 % (oxygen-free electronic) | [10] [85] [89] |
| `aluminium` | Aluminium (rein) | 237 | 2700 | 897 | 0,09 | 0,09 | – | high-purity element, ~300 K | [80] [68] [84] [88] |
| `al-6061-t6` | Aluminiumlegierung 6061-T6 (AlMg1SiCu) | 167 | 2700 | 896 | 0,09 | – | – | ~25 °C (77 °F), T6/T651 temper | [6] [84] |
| `al-5083` | Aluminiumlegierung 5083 (AlMg4,5Mn0,7), H112 | 117 | 2660 | 900 | 0,09 | – | – | room temperature (not explicitly stated for k and cp), H112 temper | [5] [84] |
| `iron` | Eisen (rein) | 80,4 | 7870 | 449 | 0,24 | – | – | high-purity element, ~300 K | [80] [70] [85] |
| `stainless-304` | Edelstahl AISI 304 (1.4301) | 16,2 | 8000 | 500 | 0,16 | 0,41 | – | mean over 0–100 °C | [4] [85] [88] |
| `stainless-316` | Edelstahl AISI 316 (1.4401) | 15 | 8000 | 500 | 0,16 | 0,41 | – | 20 °C | [77] [85] [88] |
| `grey-cast-iron` | Grauguss EN-GJL-250 | 48,5 | 7200 | 460 | 0,44 | – | – | k: upper end of 100–500 °C range (≈100 °C); cp: mean 20–200 °C; foundry works standard based on DIN EN 1561 | [53] [84] |
| `brass-cuzn37` | Messing CuZn37 (CW508L) | 120 | 8440 | 377 | 0,22 | – | – | 20 °C | [21] [85] |
| `bronze-cusn8` | Zinnbronze CuSn8 (CW453K) | 67 | 8800 | 377 | 0,06 | – | – | 20 °C (cp explicitly; k and rho room temperature) | [11] [85] |
| `titanium-grade-2` | Titan Grade 2 (Reintitan, geglüht) | 16,4 | 4510 | 523 | 0,19 | – | – | room temperature (not explicitly stated), annealed | [8] [84] |
| `ti-6al-4v` | Titanlegierung Ti-6Al-4V (Grade 5, geglüht) | 6,7 | 4430 | 526 | 0,19 | – | – | room temperature (not explicitly stated), annealed | [9] [84] |
| `inconel-718` | Nickelbasislegierung Inconel 718 | 11,4 | 8190 | 435 | 0,1 | – | – | room temperature (not explicitly stated) | [7] [86] |
| `silver` | Silber | 429 | 10500 | 235 | 0,025 | – | – | high-purity element, ~300 K | [80] [67] [84] |
| `gold` | Gold | 318 | 19300 | 129 | 0,03 | – | – | high-purity element, ~300 K | [80] [69] [86] |
| `lead` | Blei | 35,3 | 11300 | 130 | 0,28 | – | – | high-purity element, ~300 K | [80] [71] [85] |
| `zinc` | Zink | 116 | 7134 | 388 | 0,25 | – | – | high-purity element, ~300 K | [80] [72] [84] |
| `mg-az31b` | Magnesiumlegierung AZ31B | 96 | 1770 | 1010 | 0,07 | – | – | room temperature; k and rho for H24 temper, cp measured at 20 °C on as-received AZ31 sheet | [75] [54] [85] |

## Elektronik und Halbleiter

| ID | Name | λ | ρ | c_p | ε | α_s | τ_s | Gültig für | Quellen |
|---|---|---|---|---|---|---|---|---|---|
| `silicon` | Silizium (einkristallin) | 130 | 2329 | 700 | – | – | – | 300 K | [47] [46] |
| `gallium-arsenide` | Galliumarsenid | 55 | 5320 | 330 | – | – | – | 300 K | [45] [44] |
| `silicon-carbide-4h` | Siliziumkarbid (4H-SiC, einkristallin) | 370 | 3211 | 690 | 0,895 | – | – | 300 K | [49] [48] [84] |
| `diamond-cvd` | Diamant (CVD, polykristallin) | 2000 | 3520 | 520 | – | – | – | 300 K | [23] [43] |
| `fr4` | FR-4 Leiterplattenlaminat | 0,4 | 1850 | 977 | 0,91 | – | – | ~20-25 °C | [50] [1] [57] [85] |
| `solder-sac305` | Lötzinn SAC305 (Sn96,5Ag3,0Cu0,5) | 61 | 7370 | 232 | 0,04 | – | – | room temperature (not stated explicitly) | [41] [2] [84] |
| `thermal-grease` | Wärmeleitpaste (Parker Chomerics T670) | 3 | 2600 | 1000 | – | – | – | room temperature (typical values, temperature not stated) | [14] |

## Gläser und Keramik

| ID | Name | λ | ρ | c_p | ε | α_s | τ_s | Gültig für | Quellen |
|---|---|---|---|---|---|---|---|---|---|
| `alumina-96` | Aluminiumoxid 96 % (Al2O3) | 24,7 | 3720 | 880 | 0,8 | – | – | 20 °C (k); cp at 100 °C | [16] [84] |
| `aluminium-nitride` | Aluminiumnitrid (AlN) | 170 | 3340 | 720 | – | – | – | 20 °C / RT | [13] |
| `zirconia-ytzp` | Zirkonoxid (Y-TZP, gesintert) | 2,2 | 6020 | 400 | – | – | – | 20 °C (k, rho); cp at 100 °C | [17] |
| `soda-lime-glass` | Kalk-Natron-Floatglas | 0,937 | 2500 | 880 | 0,93 | 0,09 | 0,83 | 75 °F (~24 °C) | [59] [84] [91] |
| `borosilicate-borofloat33` | Borosilikatglas (SCHOTT BOROFLOAT 33) | 1,2 | 2230 | 830 | 0,92 | – | – | rho at 25 °C; k at 90 °C; cp mean 20-100 °C | [73] [84] |
| `fused-silica` | Quarzglas (Heraeus HERASIL 102) | 1,38 | 2200 | 772 | 0,93 | – | – | 20 °C (k); cp mean 0-100 °C | [39] [84] |

## Baustoffe

| ID | Name | λ | ρ | c_p | ε | α_s | τ_s | Gültig für | Quellen |
|---|---|---|---|---|---|---|---|---|---|
| `concrete` | Normalbeton | 2,15 | 2400 | 900 | 0,92 | 0,6 | – | room temperature, oven-dry/typical service (ASHRAE design value) | [24] [85] [88] |
| `aerated-concrete` | Porenbeton (Ytong PP 2-0,35) | 0,09 | 325 | 900 | 0,92 | – | – | design value at practical moisture (DIN 4108 Bemessungswert); density dry | [81] [19] [24] [85] |
| `clay-brick` | Vollziegel (gebrannter Ton) | 0,895 | 1920 | 790 | 0,93 | 0,63 | – | room temperature, ASHRAE design value | [24] [85] [88] |
| `gypsum-plasterboard` | Gipskartonplatte (GKB) | 0,25 | 680 | 960 | 0,91 | – | – | 20 C, normal indoor conditions | [60] [84] |
| `lime-cement-plaster` | Kalkzementputz / Moertel | 0,97 | 1600 | 900 | 0,91 | – | – | room temperature, ASHRAE design value | [24] [85] |

## Dämmstoffe

| ID | Name | λ | ρ | c_p | ε | α_s | τ_s | Gültig für | Quellen |
|---|---|---|---|---|---|---|---|---|---|
| `stone-wool` | Steinwolle | 0,034 | 60 | 840 | – | – | – | declared value, 10 C mean temperature, dry | [62] [61] |
| `glass-wool` | Glaswolle | 0,032 | 29 | 1030 | – | – | – | declared value, dry, ~10 C mean temperature | [78] [52] |
| `eps` | EPS (expandiertes Polystyrol) | 0,037 | 19 | 1270 | 0,935 | – | – | declared value, dry, 10 C mean temperature | [51] [84] |
| `xps` | XPS (extrudiertes Polystyrol, Styrodur 3035 CS) | 0,035 | 35 | 1210 | 0,935 | – | – | declared value (90-day aged), 10 C mean, dry | [18] [24] [84] |
| `pir` | PIR-Hartschaum | 0,02 | 32 | 920 | 0,935 | – | – | room temperature, ASHRAE 2005 design value | [24] [84] |
| `wood-fibre-insulation` | Holzfaserdaemmung (flexibel) | 0,036 | 50 | 2100 | 0,85 | – | – | declared value, 10 C mean, conditioned 23 C / 50 % RH | [74] [85] |
| `cork-board` | Backkork (expandierter Kork) | 0,039 | 110 | 1560 | – | – | – | typical values, room temperature | [3] |

## Holz

| ID | Name | λ | ρ | c_p | ε | α_s | τ_s | Gültig für | Quellen |
|---|---|---|---|---|---|---|---|---|---|
| `softwood-spruce` | Nadelholz (Fichte), quer zur Faser | 0,121 | 470 | 1620 | 0,85 | 0,59 | – | 12 % moisture content, ~20-24 C, across grain (radial/tangential) | [38] [85] [88] |
| `hardwood-oak` | Laubholz (Eiche), quer zur Faser | 0,177 | 728 | 1620 | 0,9 | 0,59 | – | 12 % moisture content, ~20-24 C, across grain (radial/tangential) | [38] [85] [88] |
| `plywood` | Sperrholz | 0,12 | 540 | 1210 | 0,83 | 0,59 | – | room temperature, typical service moisture, through-thickness | [24] [85] [88] |

## Naturstoffe und Böden

| ID | Name | λ | ρ | c_p | ε | α_s | τ_s | Gültig für | Quellen |
|---|---|---|---|---|---|---|---|---|---|
| `granite` | Granit | 3,2 | 2560 | 790 | 0,96 | 0,55 | – | room temperature, ASHRAE design value | [24] [84] [90] |
| `sandstone` | Sandstein | 3,5 | 2240 | 790 | 0,935 | – | – | room temperature, ASHRAE design value | [24] [85] |
| `dry-sand` | Quarzsand, trocken | 0,39 | 1829 | 711 | 0,9 | 0,52 | – | oven-dry, packed by air-pluviation, room temperature | [20] [85] [88] |
| `ice` | Eis (0 C) | 2,24 | 916,72 | 2096,7 | 0,966 | 0,33 | – | 0 C (273.15 K), 101325 Pa | [12] [40] [84] [89] |

## Kunststoffe und Elastomere

| ID | Name | λ | ρ | c_p | ε | α_s | τ_s | Gültig für | Quellen |
|---|---|---|---|---|---|---|---|---|---|
| `pvc-u` | PVC-U (hart) | 0,2 | 1450 | 1098 | 0,92 | – | – | 20-23 °C | [65] [56] [84] |
| `pe-hd` | PE-HD | 0,4 | 950 | 1900 | 0,92 | – | – | room temperature (guideline values) | [63] [84] |
| `pp` | PP (Homopolymer) | 0,2 | 900 | 1700 | 0,97 | – | – | room temperature (guideline values) | [64] [84] |
| `pa6` | PA 6 | 0,37 | 1140 | 1600 | 0,935 | – | – | room temperature | [26] [84] |
| `pom` | POM (Copolymer) | 0,39 | 1410 | 1400 | 0,87 | – | – | room temperature | [25] [86] |
| `pmma` | PMMA (Acrylglas) | 0,19 | 1190 | 1470 | 0,94 | – | – | 23 °C, 50 % r.h. (typical values) | [66] [87] |
| `pc` | PC (Polycarbonat) | 0,25 | 1190 | 1300 | 0,935 | – | – | room temperature | [27] [84] |
| `ptfe` | PTFE | 0,25 | 2160 | 1400 | 0,92 | – | – | 20-23 °C | [22] [84] |
| `peek` | PEEK | 0,27 | 1310 | 1100 | 0,935 | – | – | room temperature | [28] [84] |
| `abs` | ABS | 0,17 | 1040 | 1170 | 0,935 | – | – | room temperature | [42] [29] [84] |
| `epoxy-cast` | Epoxidharz (Guss, ungefüllt) | 0,17 | 1150 | 1110 | 0,935 | – | – | room temperature (cp at 0 °C) | [36] [34] [37] [84] |
| `silicone-rubber` | Silikonkautschuk | 0,25 | 1150 | 1250 | 0,95 | – | – | room temperature (k stated at 100 °C) | [79] [85] |

## Fluide

| ID | Name | λ | ρ | c_p | μ | β | ε | Gültig für | Quellen |
|---|---|---|---|---|---|---|---|---|---|
| `air-dry` | Luft (trocken) | 0,02587 | 1,204 | 1006 | 0,00001813 | 0,00341122 | – | 20 °C, ~101.325 kPa (cp at 1 bar, 15.6-26.9 °C) | [31] [33] [30] [32] [82] |
| `water` | Wasser | 0,59801 | 998,21 | 4184,1 | 0,0010016 | 0,000207 | – | 293.15 K, 0.101325 MPa, liquid | [58] [83] |
| `argon` | Argon | 0,017496 | 1,6618 | 521,61 | – | – | – | 293.15 K, 0.101325 MPa, vapor | [58] |
| `nitrogen` | Stickstoff | 0,025473 | 1,1648 | 1041,3 | – | – | – | 293.15 K, 0.101325 MPa, vapor | [58] |
| `carbon-dioxide` | Kohlendioxid | 0,016251 | 1,8393 | 846,06 | – | – | – | 293.15 K, 0.101325 MPa, vapor | [58] |
| `ethylene-glycol` | Ethylenglykol (rein) | 0,2452 | 1113,3 | 2379 | – | – | – | 20 °C (k at 23.9 °C), 101.325 kPa | [15] [55] |
| `engine-oil` | Motoröl (neu) | 0,137 | 888 | 1883 | – | – | – | ~20 °C, atmospheric pressure | [76] [35] |

## Quellen

1. Accurate Plastics (copy hosted on CERN Indico): Acculam Epoxyglas G10/FR4 - typical properties (McMaster 8667K43 sheet). <https://indico.cern.ch/event/568427/contributions/2336556/attachments/1366767/2070787/8667K43_Properties_4.pdf> (abgerufen 2026-12-02; ID `acculam-g10-fr4`)
2. MacDermid Alpha Electronics Solutions: ALPHA VACULOY SAC300,305,350,380,387,400,405 Technical Data Sheet (06 Sep 2023). <https://www.macdermidalpha.com/sites/default/files/2025-01/ALPHA-VACULOY-SAC-300-305-350-380-387-400-405-SLD-TDS-GL-EN-06Sep2023.pdf> (abgerufen 2026-12-02; ID `alpha-vaculoy-sac`)
3. Amorim Cork Solutions: Expanded insulation corkboard - Material Data Sheet, CTP-465/002, May 2026. <https://amorimcorksolutions.com/media/10945/tds_expanded-insulation-corkboard_en.pdf> (abgerufen 2026-12-02; ID `amorim-icb-tds`)
4. ASM Aerospace Specification Metals Inc.: AISI Type 304 Stainless Steel (material data sheet). <https://www.aerospacemetals.com/wp-content/uploads/2023/07/AISI-Type-304-Stainless-Steel.pdf> (abgerufen 2026-12-02; ID `asm-304`)
5. ASM Aerospace Specification Metals Inc.: Aluminum 5083-H112 (material data sheet). <https://www.aerospacemetals.com/wp-content/uploads/2023/06/Aluminum-5083-H112.pdf> (abgerufen 2026-12-02; ID `asm-5083-h112`)
6. ASM Aerospace Specification Metals Inc.: Aluminum 6061-T6; 6061-T651 (material data sheet, data from Aluminum Association via ASM/MatWeb). <https://www.aerospacemetals.com/wp-content/uploads/2023/06/Aluminum-6061-T6-6061-T651.pdf> (abgerufen 2026-12-02; ID `asm-6061-t6`)
7. ASM Aerospace Specification Metals Inc. (data attributed to Special Metals): Special Metals INCONEL Alloy 718 (material data sheet). <https://www.aerospacemetals.com/wp-content/uploads/2023/08/Special-Metals-INCONEL%C2%AE-Alloy-718.pdf> (abgerufen 2026-12-02; ID `asm-in718`)
8. ASM Aerospace Specification Metals Inc.: Titanium Grade 2, Annealed (material data sheet). <https://www.aerospacemetals.com/wp-content/uploads/2023/07/Titanium-Grade-2-Annealed-Data-Sheet.pdf> (abgerufen 2026-12-02; ID `asm-ti-gr2`)
9. ASM Aerospace Specification Metals Inc.: Titanium Ti-6Al-4V (Grade 5), Annealed (material data sheet). <https://www.aerospacemetals.com/wp-content/uploads/2023/07/Titanium-Ti-6Al-4V-Grade-5-Annealed.pdf> (abgerufen 2026-12-02; ID `asm-ti64`)
10. Aurubis AG: Material Datasheet Cu-OFE (PNA 203, OFE-OK). <https://www.aurubis.com/en/dam/jcr:411b63c7-fe07-4508-ba63-027cf5083f30/PNA%20203_Cu-OFE_C10100-EN%20%5BRP%5D.pdf> (abgerufen 2026-12-02; ID `aurubis-cu-ofe`)
11. Aurubis AG: Material Datasheet CuSn8 (PNA 283, EN CW453K / UNS C52100). <https://www.aurubis.com/dam/jcr:60503a25-ee3c-409c-bd9a-ba56173db78e/PNA%20283_CuSn8_C52100-EN.pdf> (abgerufen 2026-12-02; ID `aurubis-cusn8`)
12. arXiv (preprint; University of Texas at Austin / Rice University authors): New insights into temperature-dependent ice properties and their effect on ice shell convection for icy ocean worlds (Carnahan, Wolfenbarger, Jordan, Hesse), arXiv:2011.12502v1. <https://arxiv.org/pdf/2011.12502> (abgerufen 2026-12-02; ID `carnahan-2020-ice`)
13. CeramTec GmbH: Material Properties Alunit AlN HP - Substrates. <https://www.ceramtec-group.com/fileadmin/user_upload/Corporate/11_Downloads/12_Substrate/CeramTec_Material_Properties_Alunit_AlN_HP_-_Substrates.pdf> (abgerufen 2026-12-02; ID `ceramtec-aln-hp`)
14. Parker Hannifin, Chomerics Division (copy hosted by a distributor): Parker Chomerics catalog page 49 - Thermal Greases (T650/T660/T670 typical properties). <https://files.supersite.aruba.it/media/27458_0c3b230f90fec6930c1aea3f506bb514f95f339a.pdf> (abgerufen 2026-12-02; ID `chomerics-greases`)
15. U.S. Coast Guard CHRIS, hosted by NOAA CAMEO Chemicals: CHRIS Manual chemical data sheet: Ethylene Glycol (EGL), June 1999. <https://cameochemicals.noaa.gov/chris/EGL.pdf> (abgerufen 2026-12-02; ID `chris-egl`)
16. CoorsTek, Inc.: Advanced Alumina (material property chart). <https://www.coorstek.com/media/4235/advanced-alumina.pdf> (abgerufen 2026-12-02; ID `coorstek-advanced-alumina`)
17. CoorsTek, Inc.: Ceramic Material Properties chart (CoorsTek 01042 R, 2017). <https://coorstek.com/media/4244/ceramic-material-properties.pdf> (abgerufen 2026-12-02; ID `coorstek-ceramic-properties`)
18. Deutsches Institut fuer Bautechnik (DIBt): European Technical Assessment ETA-19/0120 of 5 March 2026: Styrodur 3035 CS / 4000 CS / 5000 CS. <https://www.dibt.de/pdf_storage/2026/ETA-19!0120(8.12.01-21!25)e.pdf> (abgerufen 2026-12-02; ID `dibt-eta-19-0120`)
19. Deutsches Institut fuer Bautechnik (DIBt): Allgemeine Bauartgenehmigung Z-17.1-828: Ytong Porenbeton-Plansteine der Rohdichteklasse 0,30 und 0,35 (29.04.2021). <https://www.dibt.de/pdf_storage/2021/Z-17.1-828(1.17.14-47!20).pdf> (abgerufen 2026-12-02; ID `dibt-z-17-1-828`)
20. Elsevier; accepted manuscript via NSF Public Access Repository: Thermal property standards using granular media with air-pluviation and heat pulse probe measurements (Dixon, Sheng, Zhou, Horton, Jones), Agricultural and Forest Meteorology 330 (2023) 109303. <https://par.nsf.gov/servlets/purl/10510298> (abgerufen 2026-12-02; ID `dixon-2023-sand`)
21. Deutsches Kupferinstitut (copy hosted on a third-party shop CDN, not on kupferinstitut.de): Werkstoff-Datenblatt CuZn37 (CW508L), Stand 2005. <https://cdn.shopify.com/s/files/1/0652/7241/4476/files/Datenblatt_CuZn37.pdf> (abgerufen 2026-12-02; ID `dki-cuzn37`)
22. DuPont (now Chemours); copy hosted by ToxicDocs: Teflon PTFE fluoropolymer resin - Properties Handbook (Table 1, Typical Properties). <https://cdn.toxicdocs.org/K6/K6RD4NNj8dVar4pb7aORgak4X/K6RD4NNj8dVar4pb7aORgak4X.pdf> (abgerufen 2026-12-02; ID `dupont-ptfe-handbook`)
23. Element Six (copy hosted by Univ. of Maryland course page): Element Six - Optics brochure (CVD diamond properties table, p. 5). <https://terpconnect.umd.edu/~antonsen/ENEE681-lectures/element_six_optics_brochure_1.pdf> (abgerufen 2026-12-02; ID `e6-optics`)
24. U.S. DOE / NREL, EnergyPlus open-source repository: EnergyPlus dataset ASHRAE_2005_HOF_Materials.idf (material properties from ASHRAE Handbook of Fundamentals 2005, Ch. 25 and Ch. 30). <https://raw.githubusercontent.com/NREL/EnergyPlus/develop/datasets/ASHRAE_2005_HOF_Materials.idf> (abgerufen 2026-12-02; ID `energyplus-ashrae2005`)
25. Ensinger GmbH: TECAFORM AH natural (POM-C) product data. <https://www.ensingerplastics.com/en/shapes/acetal-tecaform-ah-natural> (abgerufen 2026-12-02; ID `ensinger-tecaform-ah`)
26. Ensinger GmbH: TECAMID 6 natural (PA 6) product data. <https://www.ensingerplastics.com/en/shapes/products/pa6-tecamid-6-natural> (abgerufen 2026-12-02; ID `ensinger-tecamid6`)
27. Ensinger GmbH: TECANAT natural (PC) product data. <https://www.ensingerplastics.com/en/shapes/polycarbonate-tecanat-natural> (abgerufen 2026-12-02; ID `ensinger-tecanat`)
28. Ensinger GmbH: TECAPEEK natural (PEEK) product data. <https://www.ensingerplastics.com/en/shapes/products/peek-tecapeek-natural> (abgerufen 2026-12-02; ID `ensinger-tecapeek`)
29. Ensinger Inc. (hosted by Shanghai Susheng): Ensinger TECARAN ABS datasheet (reprint of Ensinger Inc. data by a distributor). <https://sushengpolymer.com/media/pdf/iZi2Cm_Ensinger-TECARAN-ABS.pdf> (abgerufen 2026-12-02; ID `ensinger-tecaran-abs`)
30. The Engineering ToolBox: Air - Specific Heat vs. Temperature at Constant Pressure. <https://www.engineeringtoolbox.com/air-specific-heat-capacity-d_705.html> (abgerufen 2026-12-02; ID `etb-air-cp`)
31. The Engineering ToolBox: Air - Thermal Conductivity vs. Temperature and Pressure (table 'Atmospheric Pressure', SI units). <https://www.engineeringtoolbox.com/air-properties-viscosity-conductivity-heat-capacity-d_1509.html> (abgerufen 2026-12-02; ID `etb-air-k`)
32. The Engineering ToolBox: Air - Dynamic and Kinematic Viscosity vs. Temperature and Pressure (table 'Dynamic (absolute) and kinematic viscosity of air at 1 atmosphere pressure'). <https://www.engineeringtoolbox.com/air-absolute-kinematic-viscosity-d_601.html> (abgerufen 2026-12-02; ID `etb-air-mu`)
33. The Engineering ToolBox: Air Density, Specific Weight and Thermal Expansion Coefficients at Varying Temperatures and Pressures. <https://www.engineeringtoolbox.com/air-density-specific-weight-d_600.html> (abgerufen 2026-12-02; ID `etb-air-rho`)
34. The Engineering ToolBox: Densities of Solids. <https://www.engineeringtoolbox.com/density-solids-d_1265.html> (abgerufen 2026-12-02; ID `etb-density-solids`)
35. The Engineering ToolBox: Engine Oil - Density and Specific Heat vs. Temperatures. <https://engineeringtoolbox.com/engine-oil-density-specific-heat-vs-temperature-d_2227.html> (abgerufen 2026-12-02; ID `etb-engine-oil`)
36. The Engineering ToolBox: Plastics - Thermal Conductivity Coefficients. <https://www.engineeringtoolbox.com/thermal-conductivity-plastics-d_1786.html> (abgerufen 2026-12-02; ID `etb-plastics-k`)
37. The Engineering ToolBox: Polymers - Specific Heats. <https://engineeringtoolbox.com/specific-heat-polymers-d_1862.html> (abgerufen 2026-12-02; ID `etb-polymers-cp`)
38. USDA Forest Service, Forest Products Laboratory (public domain): Wood Handbook - Wood as an Engineering Material, FPL-GTR-282, Chapter 4: Moisture Relations and Physical Properties of Wood (Glass & Zelinka, 2021). <https://research.fs.usda.gov/download/treesearch/62243.pdf> (abgerufen 2026-12-02; ID `fpl-wood-handbook-ch4`)
39. Heraeus Quarzglas (redistributed by UQG Optics): Heraeus Quartz Glass for Optics - Data and Properties (HQS-MO_01.7/E/04.2018), Herasil 102 data sheet. <https://www.uqgoptics.com/wp-content/uploads/2019/03/Heraeus-Herasil-102.pdf> (abgerufen 2026-12-02; ID `heraeus-herasil102`)
40. International Association for the Properties of Water and Steam (IAPWS): IAPWS R10-06(2009): Revised Release on the Equation of State 2006 for H2O Ice Ih. <https://iapws.org/technical-guidance/release/Ice-2009.download> (abgerufen 2026-12-02; ID `iapws-r10-06`)
41. Indium Corporation: Product Data Sheet Indalloy 256 (SAC305) for Preforms, Form No. 100346 R0. <https://www.indium.com/wp-content/uploads/2025/03/Indalloy256-for-Preforms-PDS-100346-R0-1.pdf> (abgerufen 2026-12-02; ID `indium-indalloy256`)
42. INEOS Styrolution (hosted by plasticker.de): Terluran GP-35 (ABS) product datasheet, revision date 08/01/2022. <https://plasticker.de/docs/recybase/40629_1772783736.pdf> (abgerufen 2026-12-02; ID `ineos-terluran-gp35`)
43. Ioffe Physico-Technical Institute: NSM Archive - Diamond (C) - Thermal properties. <https://www.ioffe.ru/SVA/NSM/Semicond/Diamond/thermal.html> (abgerufen 2026-12-02; ID `ioffe-diamond-thermal`)
44. Ioffe Physico-Technical Institute: NSM Archive - Basic Parameters of Gallium Arsenide (GaAs). <https://www.ioffe.ru/SVA/NSM/Semicond/GaAs/basic.html> (abgerufen 2026-12-02; ID `ioffe-gaas-basic`)
45. Ioffe Physico-Technical Institute: NSM Archive - Thermal properties of Gallium Arsenide (GaAs). <https://www.ioffe.ru/SVA/NSM/Semicond/GaAs/thermal.html> (abgerufen 2026-12-02; ID `ioffe-gaas-thermal`)
46. Ioffe Physico-Technical Institute: NSM Archive - Basic Parameters of Silicon (Si). <https://www.ioffe.ru/SVA/NSM/Semicond/Si/basic.html> (abgerufen 2026-12-02; ID `ioffe-si-basic`)
47. Ioffe Physico-Technical Institute: NSM Archive - Thermal properties of Silicon (Si). <https://www.ioffe.ru/SVA/NSM/Semicond/Si/thermal.html> (abgerufen 2026-12-02; ID `ioffe-si-thermal`)
48. Ioffe Physico-Technical Institute: NSM Archive - Basic Parameters of Silicon Carbide (SiC). <https://www.ioffe.ru/SVA/NSM/Semicond/SiC/basic.html> (abgerufen 2026-12-02; ID `ioffe-sic-basic`)
49. Ioffe Physico-Technical Institute: NSM Archive - Silicon Carbide (SiC) - Thermal properties. <https://www.ioffe.ru/SVA/NSM/Semicond/SiC/thermal.html> (abgerufen 2026-12-02; ID `ioffe-sic-thermal`)
50. Isola Group: 370HR Laminate and Prepreg data sheet (Rev. C, April 15, 2021). <https://www.isola-group.com/wp-content/uploads/data-sheets/370hr.pdf> (abgerufen 2026-12-02; ID `isola-370hr`)
51. Saint-Gobain Construction Products CZ a.s. (Isover): Isover EPS 100 - Technical specification (stabilized expanded polystyrene boards). <https://www.isover.cz/dokumenty/technicke-listy/tl-isover-eps-100-en.pdf> (abgerufen 2026-12-02; ID `isover-cz-eps100`)
52. Saint-Gobain ISOVER G+H AG: Technisches Datenblatt Kontur FSP 1-034 (Fassaden-Daemmplatte aus Glaswolle), Stand 21.07.26. <https://www.heinze.de/m2/61/65361/etc/08/50218108.pdf> (abgerufen 2026-12-02; ID `isover-kontur-fsp`)
53. Kemptener Eisengiesserei Adam Hönig AG: Werkstofftabelle GJL – KE-Werksnorm angelehnt an DIN EN 1561, Stand 11.12.06. <https://www.ke-ag.de/wp-content/uploads/2017/11/Werkstofftabelle_GJL.pdf> (abgerufen 2026-12-02; ID `ke-gjl`)
54. MDPI (peer-reviewed, open access): Trojanová Z. et al., Thermal Conductivity of an AZ31 Sheet after Accumulative Roll Bonding, Crystals 8(7), 278 (2018). <https://www.mdpi.com/2073-4352/8/7/278> (abgerufen 2026-12-02; ID `mdpi-az31-2018`)
55. MEGlobal: Monoethylene Glycol (MEG) Technical Product Brochure / Ethylene Glycol Product Guide. <https://www.meglobal.biz/wp-content/uploads/2019/01/Monoethylene-Glycol-MEG-Technical-Product-Brochure-PDF.pdf> (abgerufen 2026-12-02; ID `meglobal-meg-guide`)
56. NIST Cryogenics Technologies Group: Material Properties: PVC (Polyvinyl Chloride) - cryogenic property fits (4-300 K). <https://trc.nist.gov/cryogenics/materials/PVC/PVCrev.htm> (abgerufen 2026-12-02; ID `nist-cryo-pvc`)
57. NIST Cryogenics Technologies Group: Cryogenic Material Properties: G-10 CR (Fiberglass Epoxy). <https://trc.nist.gov/cryogenics/materials/G-10%20CR%20Fiberglass%20Epoxy/G10CRFiberglassEpoxy_rev.htm> (abgerufen 2026-12-02; ID `nist-g10cr`)
58. National Institute of Standards and Technology (NIST): NIST Chemistry WebBook, SRD 69: Thermophysical Properties of Fluid Systems (isothermal properties). <https://webbook.nist.gov/chemistry/fluid/> (abgerufen 2026-12-02; ID `nist-webbook-fluid`)
59. Pilkington North America, Inc.: Technical Bulletin ATS-129: Properties of Soda-Lime Silica Float Glass (04/2025). <https://www.pilkington.com/-/media/pilkington/site-content/usa/window-manufacturers/technical-bulletins/ats-129---properties-of-soda-lime-silica-float-glass.pdf> (abgerufen 2026-12-02; ID `pilkington-ats129`)
60. Saint-Gobain Rigips GmbH: Produktdatenblatt Rigips 1-Mann-Platte 12,5 (GKB, Typ A), Stand 18.02.26. <https://www.rigips.de/Dokumente/produktdatenblatter-pdb/produktdatenblatt-rigips-1-mann-platte-125.pdf> (abgerufen 2026-12-02; ID `rigips-1-mann-platte`)
61. Deutsche Rockwool GmbH & Co. KG: ROCKWOOL 800 (Rohrschale) - Produktseite, Technische Daten. <https://www.rockwool.com/de/produkte/rockwool-800/> (abgerufen 2026-12-02; ID `rockwool-800-de`)
62. ROCKWOOL Limited (UK): Technical datasheet RW Slabs (RWA45, RW3, RW4, RW5, RW6), Version 1.04 March 2026. <https://www.rockwool.com/syssiteassets/rw-uk/downloads/datasheets/rw-slabs.pdf> (abgerufen 2026-12-02; ID `rockwool-rw-slabs`)
63. Röchling Industrial: Technical Data Sheet Polystone G HD natural extruded (PE-HD / PE 300), PIM-ID 590976, Version 3.0, release 15/04/2025. <https://www.roechling.com/fileadmin/assets/Polystone%C2%AE%20G%20HD%20natural%20extruded%20%E2%80%93%20Technical%20Data%20Sheet%20%28EN%29.pdf> (abgerufen 2026-12-02; ID `roechling-polystone-g-hd`)
64. Röchling Industrial: Technical Data Sheet Polystone P (Homopolymer) natural pressed (PP-H), PIM-ID 591010, Version 4.0, release 28/10/2025. <https://www.roechling.com/fileadmin/assets/Polystone%C2%AE%20P%20%28Homopolymer%29%20natural%20pressed%20%E2%80%93%20Technical%20Data%20Sheet%20%28PL%29.pdf> (abgerufen 2026-12-02; ID `roechling-polystone-p`)
65. Röchling Industrial: Technical Data Sheet Trovidur PVC-U grey, PIM-ID 591293, Version 1.0, release 26/11/2026. <https://www.roechling.com/fileadmin/assets/93/12/Trovidur%C2%AE%20PVC-U%20grey%20%E2%80%93%20Technical%20Data%20Sheet%20%28EN%29%20%5B591293%5D.pdf> (abgerufen 2026-12-02; ID `roechling-trovidur-pvcu`)
66. Röhm GmbH (PLEXIGLAS; document carries Polyvantis branding), hosted by Vos Kunststoffen: Technical Information PLEXIGLAS GS/XT, Ref. No. 211-1, edition 04/25. <https://www.voskunststoffen.nl/files/166151/datasheet%20plexiglas%20XT%20GS.pdf> (abgerufen 2026-12-02; ID `rohm-plexiglas-211-1`)
67. Royal Society of Chemistry: Silver – Element information (data from CRC Handbook 95th ed. and Kaye & Laby Online). <https://periodic-table.rsc.org/element/47/silver> (abgerufen 2026-12-02; ID `rsc-ag`)
68. Royal Society of Chemistry: Aluminium – Element information (data from CRC Handbook 95th ed. and Kaye & Laby Online). <https://periodic-table.rsc.org/element/13/aluminium> (abgerufen 2026-12-02; ID `rsc-al`)
69. Royal Society of Chemistry: Gold – Element information (data from CRC Handbook 95th ed. and Kaye & Laby Online). <https://periodic-table.rsc.org/element/79/gold> (abgerufen 2026-12-02; ID `rsc-au`)
70. Royal Society of Chemistry: Iron – Element information (data from CRC Handbook 95th ed. and Kaye & Laby Online). <https://periodic-table.rsc.org/element/26/iron> (abgerufen 2026-12-02; ID `rsc-fe`)
71. Royal Society of Chemistry: Lead – Element information (data from CRC Handbook 95th ed. and Kaye & Laby Online). <https://periodic-table.rsc.org/element/82/lead> (abgerufen 2026-12-02; ID `rsc-pb`)
72. Royal Society of Chemistry: Zinc – Element information (data from CRC Handbook 95th ed. and Kaye & Laby Online). <https://periodic-table.rsc.org/element/30/zinc> (abgerufen 2026-12-02; ID `rsc-zn`)
73. SCHOTT AG: BOROFLOAT 33 - Technical Details. <https://www.schott.com/en-us/products/borofloat/technical-details> (abgerufen 2026-12-02; ID `schott-borofloat`)
74. STEICO SE: STEICOflex 036 - product page, technical data. <https://www.steico.com/uk/products/insulation/insulation-between-studs/flexible-thermal-insulation/steicoflex-036> (abgerufen 2026-12-02; ID `steico-flex036-uk`)
75. Tech Steel & Materials (distributor; no primary source cited): Magnesium AZ31B-H24 Plate & Sheet – property table. <https://www.techsteel.net/alloy/az31b-h24> (abgerufen 2026-12-02; ID `techsteel-az31b-h24`)
76. Thermtest Inc.: Thermal Conductivity of Fresh and Used Engine Oil (THW-L1 transient hot wire, ASTM D7896-19). <https://thermtest.com/application/thermal-conductivity-of-fresh-and-used-engine-oil> (abgerufen 2026-12-02; ID `thermtest-engine-oil`)
77. thyssenkrupp Materials (UK) Ltd: Stainless Steel 1.4401 – Material Data Sheet. <https://ucpcdn.thyssenkrupp.com/_legacy/UCPthyssenkruppBAMXUK/assets.files/material-data-sheets/stainless-steel/stainless-steel-1.4401-316.pdf> (abgerufen 2026-12-02; ID `tk-1.4401`)
78. URSA Insulation S.A. / The International EPD System: EPD URSA TERRA Mur P1203 / TER32KP, S-P-07760 (2022-12-23). <https://api.environdec.com/api/v1/EPDLibrary/Files/02d4da76-d5e6-4436-3a0a-08dae36a7faa/Data> (abgerufen 2026-12-02; ID `ursa-terra-epd`)
79. Wacker Chemie AG: Solid and Liquid Silicone Rubber - Material and Processing Guidelines, 6709en/10.25. <https://www.wacker.com/h/en-bg/medias/6709-EN.pdf> (abgerufen 2026-12-02; ID `wacker-6709`)
80. Wikipedia (primary: Ho/Powell/Liley 1974, JPCRD; Dean (ed.), Lange's Handbook, McGraw-Hill): Thermal conductivities of the elements (data page) – column citing Ho, Powell & Liley, J. Phys. Chem. Ref. Data 3, Suppl. 1 (1974) and Lange's Handbook of Chemistry 15th ed. (1999), Table 4.1; values at 300 K. <https://en.wikipedia.org/wiki/Thermal_conductivities_of_the_elements_(data_page)> (abgerufen 2026-12-02; ID `wiki-k-elements`)
81. Xella Deutschland GmbH: Ytong ThermStandard Planblock PP 2-0,35 (0,09) - Produktdatenblatt, Stand 02/2023. <https://res.cloudinary.com/baywa-ag-p/raw/upload/A33134878.pdf> (abgerufen 2026-12-02; ID `xella-ytong-thermstandard`)
82. Wikipedia: Thermal expansion – section 'Expansion in gases' (ideal gas: volumetric coefficient α_V = 1/T at constant pressure). <https://en.wikipedia.org/wiki/Thermal_expansion> (abgerufen 2026-12-02; ID `ideal-gas-beta`)
83. The Engineering ToolBox: Water Density, Specific Weight and Thermal Expansion Coefficients - Temperature and Pressure Dependence (table 'Water - Density, Specific Weight and Thermal Expansion Coefficients', degree Celsius). <https://www.engineeringtoolbox.com/water-density-specific-weight-d_595.html> (abgerufen 2026-12-02; ID `etb-water-beta`)
84. The Engineering ToolBox: Emissivity Coefficients of Common Materials (table 'Surface Emissivity Coefficients'; values stated as based on 300 K). <https://www.engineeringtoolbox.com/emissivity-coefficients-d_447.html> (abgerufen 2026-12-02; ID `etb`)
85. FLIR Systems, Inc. (PDF hosted by RS Components): Thermography Reference documentation, Publ. No. T810442 rel. AB (2019), section 10 'Emissivity tables', Table 10.1 (spectrum column: T = total, SW 2-5 um, LW 8-14 um, LLW 6.5-20 um). <https://docs.rs-online.com/8512/A700000009060822.pdf> (abgerufen 2026-12-02; ID `flir-t810442`)
86. Design 1st: Emmissivity Values (compiled table, 6 pages, no temperatures given). <https://www.design1st.com/Design-Resource-Library/engineering_data/ThermalEmissivityValues.pdf> (abgerufen 2026-12-02; ID `design1st`)
87. ThermoWorks: Emissivity Table (for infrared thermometers). <https://www.thermoworks.com/emissivity-table/> (abgerufen 2026-12-02; ID `thermoworks`)
88. McGraw-Hill Education (Çengel & Ghajar): Heat and Mass Transfer, Appendix 1, Table A-19 'Solar radiative properties of materials' (data from Sharma & Sharma, Energy 14 (1989) 805-810). <https://highered.mheducation.com/sites/dl/free/0073398187/1016975/Appendix1.pdf> (abgerufen 2026-12-02; ID `cengel-a19`)
89. The Engineering ToolBox: Solar Radiation Absorbed by Materials. <https://www.engineeringtoolbox.com/solar-radiation-absorbed-materials-d_1568.html> (abgerufen 2026-12-02; ID `etb-solar-absorbed`)
90. IES Virtual Environment documentation: Table 14 Solar Absorptivity. <https://help.iesve.com/ve2021/table_14_solar_absorptivity.htm> (abgerufen 2026-12-02; ID `iesve-table14`)
91. Lawrence Berkeley National Laboratory, Windows & Daylighting: New style tables and graphs v10.4 (IGDB peer review; clear float glass 4/6/10 mm, T_sol and R_sol). <https://windows.lbl.gov/sites/default/files/2025-03/new_style_tables_and_graphsv104.pdf> (abgerufen 2026-12-02; ID `lbnl-igdb-tables`)
