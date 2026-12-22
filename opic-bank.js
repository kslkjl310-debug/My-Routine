/* OPIc 15문항 모의고사용 질문은행 — 직접 만든 문제예요.
   구조: 1번 자기소개 / 2~10번 선택주제 3세트(경험·습관 → 묘사 → 경험담) / 11~13번 롤플레이 / 14~15번 심화(비교·이슈).
   매번 다른 주제 조합이 나오도록 opic-plus.js가 날짜와 진행 횟수로 골라요. 질문을 더하려면 아래 목록에 이어 쓰면 돼요. */
window.OPIC_BANK = {
  intro: [
    "Let's get started. Please introduce yourself. Tell me where you live, what you do during the week, and what you like to do when you have free time.",
    "Hello, and welcome to the test. To begin, tell me a little about yourself. What does a normal day look like for you, and what are you interested in these days?",
    "Thanks for joining. I'd like to hear about you first. Who is in your life, what keeps you busy, and what do you look forward to at the end of the day?",
    "Let's begin with a simple one. Tell me about yourself: your daily routine, your home, and one thing you enjoy doing in your spare time."
  ],
  survey: [
    { key: "movies", ko: "영화 보기", qs: [
      "You said you enjoy watching movies. What kind of movies do you usually watch, and how do you watch them: at a theater, at home, or on your phone? Tell me about your habits.",
      "Describe your favorite place to watch a movie. What does it look like, what is the atmosphere like, and what makes it comfortable for you?",
      "Tell me about a movie you watched that stayed in your mind. What was it about, who were you with, and why was it so memorable?"
    ] },
    { key: "music", ko: "음악 감상", qs: [
      "What kind of music do you like to listen to? When and where do you usually listen, and what do you use to play it?",
      "Describe a singer or band that you like. What are they like, what are their songs about, and why do you enjoy them?",
      "Think about a time when a song or a concert really lifted your mood. What was happening, what did you listen to, and how did it change your day?"
    ] },
    { key: "homevacation", ko: "집에서 보내는 휴가", qs: [
      "When you have a few days off, how do you spend them at home? Walk me through what you usually do and why you prefer to stay in.",
      "Describe the space in your home where you relax the most on vacation. What is in it, and what makes it special to you?",
      "Tell me about one particular holiday you spent at home that turned out better than you expected. What did you do and how did it feel?"
    ] },
    { key: "park", ko: "공원 가기", qs: [
      "How often do you go to a park? Tell me who you go with, what you do there, and what time of day you like best.",
      "Describe a park you often visit. What does it look like, what can people do there, and what do you like about it?",
      "Tell me about something unexpected that happened to you in a park. What happened, and how did you handle it?"
    ] },
    { key: "shopping", ko: "쇼핑하기", qs: [
      "What do you usually shop for, and where? Do you prefer going to stores or buying online? Tell me about your shopping habits.",
      "Describe a store or shopping area that you like. What does it sell, how is it arranged, and why do you keep going back?",
      "Tell me about a time you bought something and later wished you had chosen differently, or a time it was a perfect purchase. What happened?"
    ] },
    { key: "concert", ko: "콘서트 보기", qs: [
      "Do you ever go to concerts? Tell me what kind you like, who you go with, and how you usually get tickets.",
      "Describe the best concert venue you have been to. What did it look like, and what was the crowd like?",
      "Tell me about the most exciting concert you have ever been to. What happened from the moment you arrived until the end?"
    ] },
    { key: "walking", ko: "조깅·걷기", qs: [
      "You said you jog or walk sometimes. How often do you do it, where do you go, and what do you think about while you move?",
      "Describe the place where you usually walk or jog. What can you see along the way, and how does it change with the seasons?",
      "Tell me about a walk or a run that was especially hard or especially enjoyable. What happened and how did you feel afterwards?"
    ] },
    { key: "domestictrip", ko: "국내여행", qs: [
      "Tell me about how you usually travel inside Korea. Who do you go with, how do you get there, and what do you do when you arrive?",
      "Describe a place in Korea that you would recommend to a visitor. What is it like and what should they not miss?",
      "Tell me about a trip in Korea that did not go as planned. What went wrong, and how did it end?"
    ] },
    { key: "overseastrip", ko: "해외여행", qs: [
      "How do you prepare when you travel abroad? Tell me what you usually do before the trip, at the airport, and on the plane.",
      "Describe a city or country that you visited and liked. What was it like, and what did you do there?",
      "Tell me about a difficult moment you had on a trip overseas, perhaps a language problem or a lost item. What happened and how was it solved?"
    ] },
    { key: "housing", ko: "혼자 사는 집", qs: [
      "Tell me about the place where you live. What kind of home is it, who lives there, and how do you spend time in it?",
      "Describe your favorite room at home. What is in it, how is it arranged, and why do you like it?",
      "Tell me about a time something broke or went wrong at home. What happened, and what did you do to fix it?"
    ] }
  ],
  surprise: [
    { key: "weather", ko: "날씨·계절", qs: [
      "What is the weather like in your country through the year? Which season do you like most, and what do you usually do in each?",
      "Describe the weather today, or a typical day in your favorite season. What do people wear, and what is the mood outside?",
      "Tell me about a time bad weather changed your plans. What was going to happen, what did the weather do, and what did you do instead?"
    ] },
    { key: "transport", ko: "교통수단", qs: [
      "How do you usually get around town or to work or school? What do you like and dislike about it?",
      "Describe the public transportation in your area. What kinds are there, how do they work, and what is it like at busy hours?",
      "Tell me about a time you were late or got lost while traveling. What happened and how did you get where you needed to go?"
    ] },
    { key: "bank", ko: "은행", qs: [
      "How do you usually do your banking: at a branch, at an ATM, or with an app? Tell me about your habits and why.",
      "Describe the bank you use most. What does it look like, how do the people there work, and what do you like about it?",
      "Tell me about a time you had a problem at a bank or with your account. What was the problem and how was it solved?"
    ] },
    { key: "health", ko: "병원·건강", qs: [
      "What do you do to stay healthy? Tell me about your habits with food, sleep, and exercise.",
      "Describe a hospital or clinic you have been to. What was it like, and how did the staff treat you?",
      "Tell me about a time you were sick or hurt. What happened, who helped you, and how did you recover?"
    ] },
    { key: "tech", ko: "인터넷·기술", qs: [
      "How do you use the internet in your daily life? Tell me what you do online and which sites or apps you use most.",
      "Describe a device or gadget you could not live without. What does it look like and what do you use it for?",
      "Tell me about a time technology failed you at a bad moment. What happened and how did you deal with it?"
    ] },
    { key: "eatingout", ko: "외식·음식", qs: [
      "How often do you eat out? Tell me what kinds of food you choose and who you usually go with.",
      "Describe a restaurant you like. What is the food like, how does the place feel, and why do you go there?",
      "Tell me about a meal out that went wrong or was surprisingly good. What happened?"
    ] },
    { key: "recycling", ko: "재활용", qs: [
      "How do people recycle where you live? Tell me what you do at home with plastic, paper, and food waste.",
      "Describe the place where you take out the trash or recycling. What does it look like and how does the system work?",
      "Tell me about a time you made a mistake with recycling or helped someone learn how to do it. What happened?"
    ] },
    { key: "phone", ko: "휴대폰", qs: [
      "How do you use your cell phone during a normal day? Tell me what you do on it from morning to night.",
      "Describe your phone. What does it look like, what features do you like, and what would you change?",
      "Tell me about a time you lost your phone or it stopped working. What did you do, and how did it affect you?"
    ] }
  ],
  role: [
    { key: "movies", ko: "영화관", qs: [
      "Imagine that you want to see a movie with a friend this weekend, and I work at a movie theater. Call me and ask me three or four questions to get the information you need, such as the time, the price, and the seats.",
      "I'm sorry. The show you wanted is sold out, and the theater is also having a problem with its sound system. Explain the problem to your friend and offer two or three other ways to enjoy your weekend.",
      "Has something like this ever happened to you, when your plans for a movie or an outing fell through? Tell me the whole story, from the beginning to the end."
    ] },
    { key: "concert", ko: "콘서트 예매", qs: [
      "Pretend I am the person at a ticket office for a concert you want to see. Ask me three or four questions to find out about the date, the price, the seats, and how to get in.",
      "I am afraid that the concert has been moved to a different day, and you cannot go on the new date. Tell your friend about the change and suggest two or three alternatives.",
      "Tell me about a time when you had trouble getting tickets or when an event changed at the last minute. What happened and how did it end?"
    ] },
    { key: "shopping", ko: "쇼핑몰", qs: [
      "Imagine you are in a store and I am a salesperson. You want to buy a gift for a family member. Ask me three or four questions about the products, prices, and returns.",
      "You went home and found that the item you bought is broken. Call the store, explain what is wrong, and suggest two or three ways they could fix it.",
      "Tell me about a time you had a problem with something you bought. What was wrong, what did you do, and was it solved?"
    ] },
    { key: "domestictrip", ko: "국내여행 예약", qs: [
      "You want to take a short trip inside Korea next month, and I work at a travel agency. Ask me three or four questions about the places, the transportation, and the hotel.",
      "There is a problem. The hotel you booked is full on the days you planned, and the train is delayed. Explain it to your travel partner and give two or three other plans.",
      "Tell me about a trip where something unexpected changed your plans. What was the problem and how did you handle it?"
    ] },
    { key: "park", ko: "공원 행사", qs: [
      "A community event is being held in a park near you, and I am at the information desk. Ask me three or four questions about the time, the activities, and what to bring.",
      "The event has been canceled because of heavy rain. Tell your friends what happened and suggest two or three other things you could do together.",
      "Tell me about an event you looked forward to that did not happen as planned. What was it, and how did you feel?"
    ] }
  ],
  adv: [
    { key: "movies", ko: "영화·영상", qs: [
      "How have the ways people watch movies and shows changed from when you were young until now? Compare the past and the present, and tell me which you prefer and why.",
      "Some people say that streaming services are hurting movie theaters. What do you think about this issue, and what do you think will happen to theaters in the future?"
    ] },
    { key: "music", ko: "음악", qs: [
      "How has the way people find and listen to music changed over the years? Compare how it was in the past with how it is now.",
      "Many people say that younger listeners no longer listen to whole albums. Do you think this is a problem? Explain your opinion with reasons."
    ] },
    { key: "shopping", ko: "쇼핑", qs: [
      "How has shopping changed in your country over the last ten to twenty years? Compare it with the past and tell me what you think about the changes.",
      "Online shopping is growing very fast, and many small stores are closing. What do you think of this issue, and what should be done about it?"
    ] },
    { key: "travel", ko: "여행", qs: [
      "How has travel changed since you were a child? Think about planning, transportation, and what people do on a trip, and compare past and present.",
      "Some popular tourist spots are now too crowded and are being damaged. What do you think about this issue, and what could be done?"
    ] },
    { key: "tech", ko: "기술", qs: [
      "How has technology changed the way you and your family communicate compared with the past? Give examples of the differences.",
      "People worry that they spend too much time on their phones and screens. What do you think about this issue, and what should people do about it?"
    ] },
    { key: "housing", ko: "주거", qs: [
      "How have homes and neighborhoods in your country changed compared with the past? Describe the differences and tell me what you think of them.",
      "Housing prices are very high in many cities, and young people find it hard to buy a home. What do you think about this issue, and what could help?"
    ] },
    { key: "health", ko: "건강", qs: [
      "How have people's ideas about health and exercise changed compared with the past? Give examples and tell me which you think is better.",
      "Many people say that they are too busy to take care of their health. What do you think causes this problem, and what could people do about it?"
    ] },
    { key: "transport", ko: "교통", qs: [
      "How has transportation in your city changed over the years? Compare what it was like in the past with what it is like now.",
      "Traffic and air pollution are serious problems in big cities. What do you think should be done about them, and what can each person do?"
    ] }
  ]
};
