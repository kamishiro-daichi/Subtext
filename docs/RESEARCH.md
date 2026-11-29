# Research basis: design exemplars, the audience, and how we argue value without a field trial

Status: 2026-11-22. Sources are listed at the end; claims in this file point to them.

## 1. Design exemplars, and what Subtext takes from each

| Source | What it says | What Subtext does |
|---|---|---|
| Apple Human Interface Guidelines, Onboarding [1] | People should ideally understand an app by experiencing it; if onboarding is needed it should be fast, fun and optional, and brief onboarding elements can live inside the main experience. Instructions about an area of the interface belong next to that area. | No instruction screens. The practice meeting is the onboarding. A hint appears once, next to the control it explains, and never again. |
| Nielsen Norman Group, progressive disclosure [2] | Defer advanced or rarely used features to a secondary screen. | Each screen shows one thing. Details (evidence, original words, settings, the model) sit one tap away. |
| GOV.UK, Writing for user interfaces [3] and Home Office, Designing for people with limited English [4] | Put the important words first and drop unnecessary words; use the users' own language. For people with limited English: short sentences of about 15 words on average, active voice, no contractions. | A word budget per screen (`docs/design/v3/README.md`, v7). No contractions in UI copy. Labels say the thing ("Total cost", not "This is the total cost") [5]. |
| Google Live Transcribe [6][7] | Designed and validated with Gallaudet University; one tap to start; the captions are the screen. | One primary action per screen; the conversation is the screen; validation with real users is planned and stated as missing (section 4). |
| The slide critique the owner shared | Generated material repeats labels on every block, numbers things that are not sequences, adds brackets and side rules for emphasis, colours without meaning, breaks lines anywhere, and ends with a wall of disclaimers. | Say each label once; no decorative numbering, brackets or side rules; colour only with meaning; Japanese short text breaks at phrase boundaries with `word-break: auto-phrase` [8]; disclaimers once, in setup and the notice, never on every screen. |

## 2. Audience: people who use American English as a second language

**Why American English first.** The judges, the rules and the video are in English. American workplace culture is described as the lowest-context communication culture: good communication is expected to be explicit and taken at face value [9][10]. That makes the exceptions hard for newcomers: polite formulas, idioms and indirect replies that do not mean what they say ("I'll see if I can make it", "Let's grab coffee sometime", "It'd be great if you could…"). Research on second-language listeners shows exactly this gap. Comprehension of implied meaning in English (indirect refusals and indirect opinions) is measured separately from vocabulary, and learners living in the English-speaking environment improved in speed but only marginally in accuracy over time [11]. Comprehension of implied meaning is predicted by proficiency, then by the intensity of real interaction, then by length of residence [12]. In a study-abroad group, gains in comprehension speed went with the amount of speaking and reading outside class [21]. Comprehension speed tracks how quickly the listener accesses word meanings, not working memory [13].

**How many people.** More than 1.17 million international students were enrolled in US higher education in 2024/25, 6 % of all students [14]. More than 25 million people in the US have limited English proficiency [15]. Japanese, Indian, Chinese and Korean newcomers come from cultures described as higher-context than the US [10].

**What this means for the product.** The problem is not vocabulary but implied meaning, under time pressure, in real conversations, and real interaction itself is one of the strongest predictors of improvement [12]. Subtext keeps people in those conversations and makes them succeed: it explains the implied meaning of common American phrases at the moment they are said, helps with the parts that overflow, and records the moments the person handled.

**Medical framing removed.** Earlier drafts named listening difficulties such as LiD/APD. We have no clinical data and make no clinical claim, so the product is described by situation ("following fast conversation in a second language"), never by condition. Anyone who finds fast speech hard to follow may use it; the README says it is not a medical tool.

## 3. AI and translation: what is free, private and allowed

| Option | Cost and access | Privacy | Hackathon fit | Decision |
|---|---|---|---|---|
| Rules and the phrase dictionary | Free, offline | On the device | Not AI | The core. Everything works without AI. |
| Firebase AI Logic with Gemini Nano (on the device) | Free | On the device | Required at runtime by the rules | Plain restatements and "In my language" explanations of a line. |
| Firebase AI Logic cloud (Gemini free tier) | Free tier, no billing | Leaves the device | Required route for devices without Nano | Fictional practice lines only, after consent (AGENTS rule 5 (d)). |
| Chrome Translator API (on the device) | Free; in Chrome stable on desktop, not on mobile [17][18] | On the device [19] | Not Firebase AI Logic | Optional fallback for translating a gloss or a restatement into the user's language when Nano is unavailable. |
| Google Cloud Translation API | First 500,000 characters per month free, applied as a monthly credit; $20 per million after that [20] | Leaves the device | Not required | Not used: it needs a billing account and would send other people's words off the device. |

## 4. Arguing value without a field trial

We have no participants, no clinical partners and no real-world deployment. We say so plainly and argue value with evidence that a judge can check:

1. **The problem is large and documented**: section 2 numbers [14][15].
2. **The mechanism is grounded in published research**: implied meaning is a separate, slow-to-close gap for second-language listeners [11][12]; real interaction predicts improvement [12][21]; speed depends on fast access to word meanings [13]. Each part of the product maps to one of these findings: phrase glosses for implied meaning, help that fades to keep people in real interactions, word glosses and the overflow term for speed under time pressure.
3. **The technology is measured, not asserted**: precision and recall of the rules on independent and fresh corpora, the model's simulation with its limits, the TypeScript-to-Python check, end-to-end flows.
4. **The practice material is fictional on purpose**: anyone can reproduce every screen and every number; no real person's speech was needed or stored.
5. **A validation plan is ready**: a within-person comparison in the practice (questions answered with and without help, by question type), repair-phrase use, and fading help over two weeks; the owner pilot reports these figures and states that one person is not a study.

## 5. Breakdowns are normal: repair

A comparison of conversation in 12 languages from 8 language families found one shared system of "other-initiated repair": the listener signals trouble and the speaker fixes the message [22]. It is used about once every 1.4 minutes in any language [22]. There are three kinds of repair initiator, from least to most specific: an open request ("Huh?"), a restricted request about one part ("Who?"), and a restricted offer that proposes a candidate ("She had a boy?") [23]. People prefer the most specific kind possible, because it leaves the other speaker less to work out [23].

What this means for the product: asking again is not a learner's behaviour; every speaker does it. A second-language listener is not missing the move, they pay more for it: they miss more, and finding the right words to ask costs attention and face. Subtext lowers that cost (it shows which part was lost and one line to say) and chooses the kind of repair by the same principle of specificity (`docs/MODEL.md` §5). Success is measured as breakdowns noticed and repaired, not as quiz scores.

## 6. Varieties: regional expressions, Japanese dialects, Ainu

**American regional expressions.** The Dictionary of American Regional English records regional words and phrases of American English, based on a survey of about 3,000 people across the United States [24]. We do not copy its entries; our dictionary uses our own glosses for widely used regional and informal expressions, and explains the expression, never the speaker (AGENTS rule 12).

**Japanese dialects (future work).** Japan's national institute for Japanese language publishes the Corpus of Japanese Dialects (COJADS), built from 1977–1985 recordings of natural conversation at about 200 locations [25]. Direct morphological analysis of dialect transcripts is still an open problem; the corpus analyses the standard-Japanese translation instead [26]. On-device speech recognition is trained mostly on standard speech, so Subtext's design must still help when recognition fails: "What was that?" marks the moment and offers an open request even when no text was recognized.

**Ainu is a language, not a dialect.** UNESCO listed Ainu as critically endangered in 2009; Kyoto University has built speech recognition and synthesis for archived Ainu folklore recordings to help museums transcribe them [27]. A researcher in that work has written about what AI for Ainu should and should not do [28]. Subtext ships nothing for Ainu; any work there belongs to the community and its researchers.

## Sources

1. Apple, Human Interface Guidelines: Onboarding. https://developer.apple.com/design/human-interface-guidelines/onboarding
2. Nielsen Norman Group, Progressive Disclosure (via IxDF and NN/g). https://www.nngroup.com/videos/progressive-disclosure/ ; https://ixdf.org/encyclopedia/progressive_disclosure.html
3. GOV.UK Service Manual, Writing for user interfaces. https://www.gov.uk/service-manual/design/writing-for-user-interfaces
4. UK Home Office, Designing for people with limited English. https://design.homeoffice.gov.uk/design-and-content/content/designing-for-limited-english
5. Welsh Government, Writing user interfaces. https://www.gov.wales/writing-user-interfaces
6. Google, Making audio more accessible with two new apps (Live Transcribe). https://blog.google/outreach-initiatives/accessibility/making-audio-more-accessible-two-new-apps/
7. Google Research, Real-time Continuous Transcription with Live Transcribe. https://research.google/blog/real-time-continuous-transcription-with-live-transcribe/
8. Chrome for Developers, Introducing four new international features in CSS (`word-break: auto-phrase`). https://developer.chrome.com/blog/css-i18n-features
9. Erin Meyer, The Culture Map, summarised in Welcome to the Jungle, The 8 keys for managing multicultural teams. https://www.welcometothejungle.com/en-GB/articles/keys-managing-multicultural-teams
10. Erin Meyer, cultural profile tool, Communicating scale. https://erinmeyer.com/
11. Taguchi, N. (2008). The role of learning environment in the development of pragmatic comprehension. Studies in Second Language Acquisition. https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/role-of-learning-environment-in-the-development-of-pragmatic-comprehension/46D374BA07F69B14B78374205AB2233E
12. Implied meaning comprehension, proficiency, length of residence and intensity of interaction. Applied Pragmatics. https://www.jbe-platform.com/content/journals/10.1075/ap.19008.sag
13. Taguchi, N. (2008). The effect of working memory, semantic access, and listening abilities on the comprehension of conversational implicatures in L2 English. https://benjamins.com/online/ebop/publications/47956
14. Institute of International Education, Open Doors 2025. https://www.aap.com.au/aapreleases/cision20251117ae25334 ; https://global.lehigh.edu/news/lehigh-university-international-student-enrollment-2024-2025
15. Boostlingo, Map of Limited English Proficiency populations by state (ACS 2019–2023). https://boostlingo.com/resources/lep-state-map/
16. (merged into 10)
17. Chrome for Developers, Translator API on Chromebook Plus and desktop (Chrome 144). https://developer.chrome.com/blog/ai-translation-chromebook-plus
18. Chrome for Developers, Client-side translation with AI (desktop only). https://developer.chrome.com/docs/ai/translate-on-device
19. Chrome for Developers, Translator (modern web guidance). https://developer.chrome.com/docs/modern-web-guidance/guides/built-in-ai/translator
20. Google Cloud, Cloud Translation pricing. https://cloud.google.com/translate/pricing
21. Taguchi, N. (2008). Cognition, language contact, and the development of pragmatic comprehension in a study-abroad context. Language Learning 58(1). https://experts.nau.edu/en/publications/cognition-language-contact-and-the-development-of-pragmatic-compr/
22. Dingemanse, M. et al. (2015). Universal principles in the repair of communication problems. PLoS ONE 10(9). https://research-information.bris.ac.uk/en/publications/universal-principles-in-the-repair-of-communication-problems/
23. Same article, full text. https://pmc.ncbi.nlm.nih.gov/articles/PMC4573759
24. Georgetown University Library guide: Dictionary of American Regional English. https://guides.library.georgetown.edu/english4968/dictionaries
25. NINJAL, COJADS search guide (2024). https://www2.ninjal.ac.jp/cojads/content/cojads-chunagon_guide.pdf
26. Ogiso et al. (2026). Morphological analysis of western Japanese dialect transcripts with Kansai-dialect UniDic. NLP 2026. https://www.anlp.jp/proceedings/annual_meeting/2026/pdf_dir/Q2-13.pdf
27. Kyoto University, automatic speech recognition and synthesis of Ainu (2020). https://www.kyoto-u.ac.jp/ja/research-news/2020-10-15-0
28. Okuda, T. (2022). Automatic processing of Ainu by AI: what has been achieved, what is expected, what should not be done. Bulletin of the Ainu Culture Research Center 7. https://www.hm.pref.hokkaido.lg.jp/wp-content/uploads/2025/01/bulletin_ACRC_vol7_01_p001_008.pdf
