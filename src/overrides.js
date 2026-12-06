// Hand-checked fight cards, keyed by UFCalendar event slug (the part after
// /ufc/ in the page URL). When an event is listed here, this list decides who
// fights whom, even if the API has a card: the API can lag days behind
// cancellations and opponent changes. Results still come from the API when
// the same two fighters appear there. Remove a scrapped bout here and the
// site drops it on the next deploy.
// section is "main", "prelims" or "early prelims"; leave it "" when the
// source doesn't split the card (the page then shows one plain list).
// Source: ufc.com event pages plus recent news, checked 2026-12-06.
// UFC 337 (2027-02-20) and the Feb 27 and Mar 6 2027 Fight Nights had no
// announced bouts yet.
export const CARD_OVERRIDES = {
  "ufc-fight-night-2026-12-05": [
    {
      "a": "Israel Adesanya",
      "b": "Roman Kopylov",
      "weightClass": "Middleweight",
      "isTitle": false,
      "isMain": true,
      "section": "main",
      "result": ""
    },
    {
      "a": "Ian Machado Garry",
      "b": "Yaroslav Amosov",
      "weightClass": "Welterweight",
      "isTitle": false,
      "isMain": false,
      "section": "main",
      "result": ""
    },
    {
      "a": "Luke Riley",
      "b": "Gabriel Santos",
      "weightClass": "Featherweight",
      "isTitle": false,
      "isMain": false,
      "section": "main",
      "result": ""
    },
    {
      "a": "Levan Chokheli",
      "b": "Islam Dulatov",
      "weightClass": "Welterweight",
      "isTitle": false,
      "isMain": false,
      "section": "main",
      "result": ""
    },
    {
      "a": "Mairon Santos",
      "b": "Akbar Abdullaev",
      "weightClass": "Lightweight",
      "isTitle": false,
      "isMain": false,
      "section": "main",
      "result": ""
    },
    {
      "a": "Magomed Tuchalov",
      "b": "Ion Cuțelaba",
      "weightClass": "Light Heavyweight",
      "isTitle": false,
      "isMain": false,
      "section": "main",
      "result": ""
    },
    {
      "a": "Uran Satybaldiev",
      "b": "Ivan Gnizditskiy",
      "weightClass": "Light Heavyweight",
      "isTitle": false,
      "isMain": false,
      "section": "prelims",
      "result": ""
    },
    {
      "a": "Abdul Hussein",
      "b": "Hecher Sosa",
      "weightClass": "Bantamweight",
      "isTitle": false,
      "isMain": false,
      "section": "prelims",
      "result": ""
    },
    {
      "a": "Mateusz Rębecki",
      "b": "Elves Brener",
      "weightClass": "Lightweight",
      "isTitle": false,
      "isMain": false,
      "section": "prelims",
      "result": ""
    },
    {
      "a": "Modestino Rodrigues",
      "b": "Matthieu Duclos",
      "weightClass": "Middleweight",
      "isTitle": false,
      "isMain": false,
      "section": "prelims",
      "result": ""
    },
    {
      "a": "Bruno Silva",
      "b": "Jafel Filho",
      "weightClass": "Flyweight",
      "isTitle": false,
      "isMain": false,
      "section": "prelims",
      "result": ""
    },
    {
      "a": "Pavel Andrusca",
      "b": "Mehemmedeli Osmanli",
      "weightClass": "Bantamweight",
      "isTitle": false,
      "isMain": false,
      "section": "prelims",
      "result": ""
    },
    {
      "a": "Marco Tulio",
      "b": "JunYong Park",
      "weightClass": "Middleweight",
      "isTitle": false,
      "isMain": false,
      "section": "prelims",
      "result": ""
    },
    {
      "a": "Anvarbek Daniyalbekov",
      "b": "Robert Bryczek",
      "weightClass": "Middleweight",
      "isTitle": false,
      "isMain": false,
      "section": "prelims",
      "result": ""
    }
  ],
  "ufc-335-2026-12-13": [
    {
      "a": "Charles Oliveira",
      "b": "Diego Lopes",
      "weightClass": "Lightweight",
      "isTitle": false,
      "isMain": true,
      "section": "main",
      "result": ""
    },
    {
      "a": "Alex Pereira",
      "b": "Sergei Pavlovich",
      "weightClass": "Heavyweight",
      "isTitle": false,
      "isMain": false,
      "section": "main",
      "result": ""
    },
    {
      "a": "Brandon Moreno",
      "b": "Charles Johnson",
      "weightClass": "Flyweight",
      "isTitle": false,
      "isMain": false,
      "section": "main",
      "result": ""
    },
    {
      "a": "King Green",
      "b": "Jared Gordon",
      "weightClass": "Catchweight (165 lb)",
      "isTitle": false,
      "isMain": false,
      "section": "main",
      "result": ""
    },
    {
      "a": "Damian Pinas",
      "b": "Christopher Ewert",
      "weightClass": "Light Heavyweight",
      "isTitle": false,
      "isMain": false,
      "section": "main",
      "result": ""
    },
    {
      "a": "Kyler Phillips",
      "b": "Ethyn Ewing",
      "weightClass": "Bantamweight",
      "isTitle": false,
      "isMain": false,
      "section": "prelims",
      "result": ""
    },
    {
      "a": "Chase Hooper",
      "b": "Chris Padilla",
      "weightClass": "Lightweight",
      "isTitle": false,
      "isMain": false,
      "section": "prelims",
      "result": ""
    },
    {
      "a": "Chris Gutierrez",
      "b": "Cody Haddon",
      "weightClass": "Bantamweight",
      "isTitle": false,
      "isMain": false,
      "section": "prelims",
      "result": ""
    },
    {
      "a": "Malcolm Wellmaker",
      "b": "John Yannis",
      "weightClass": "Catchweight (145 lb)",
      "isTitle": false,
      "isMain": false,
      "section": "prelims",
      "result": ""
    },
    {
      "a": "Quentin Pasley",
      "b": "Junior Tafa",
      "weightClass": "Light Heavyweight",
      "isTitle": false,
      "isMain": false,
      "section": "early prelims",
      "result": ""
    },
    {
      "a": "Jacqueline Cavalcanti",
      "b": "Michelle Montague",
      "weightClass": "Women's Bantamweight",
      "isTitle": false,
      "isMain": false,
      "section": "early prelims",
      "result": ""
    },
    {
      "a": "Roque Conceição",
      "b": "Nilson Rojas",
      "weightClass": "Flyweight",
      "isTitle": false,
      "isMain": false,
      "section": "early prelims",
      "result": ""
    }
  ],
  "ufc-fight-night-2027-01-17": [
    {
      "a": "Yair Rodriguez",
      "b": "Steve Garcia",
      "weightClass": "Featherweight",
      "isTitle": false,
      "isMain": true,
      "section": "",
      "result": ""
    },
    {
      "a": "Daniel Rodriguez",
      "b": "Roberto Soldic",
      "weightClass": "Welterweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Geoff Neal",
      "b": "Chris Curtis",
      "weightClass": "Welterweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Chidi Njokuani",
      "b": "Ignacio Bahamondes",
      "weightClass": "Welterweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Ryan Spann",
      "b": "Louie Sutherland",
      "weightClass": "Heavyweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Kennedy Nzechukwu",
      "b": "Elisha Ellison",
      "weightClass": "Heavyweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Gilbert Urbina",
      "b": "Robert Valentin",
      "weightClass": "Middleweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Alden Coria",
      "b": "Michael Aljarouj",
      "weightClass": "Flyweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Diego Ferreira",
      "b": "MarQuel Mederos",
      "weightClass": "Lightweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Magomed Zaynukov",
      "b": "Piero Guaylupo",
      "weightClass": "Lightweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "John Garza",
      "b": "Toshiomi Kazama",
      "weightClass": "Bantamweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Steven Asplund",
      "b": "Gokhan Saricam",
      "weightClass": "Heavyweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Sam Hughes",
      "b": "Karolina Kowalkiewicz",
      "weightClass": "Women's Strawweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    }
  ],
  "ufc-fight-night-2027-01-23": [
    {
      "a": "Gabriel Bonfim",
      "b": "Sean Brady",
      "weightClass": "Welterweight",
      "isTitle": false,
      "isMain": true,
      "section": "",
      "result": ""
    },
    {
      "a": "Pat Sabatini",
      "b": "Vinicius Oliveira",
      "weightClass": "Featherweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Neil Magny",
      "b": "Daniil Donchenko",
      "weightClass": "Welterweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Azamat Bekoev",
      "b": "Eric McConico",
      "weightClass": "Middleweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Yadier del Valle",
      "b": "Ezra Elliott",
      "weightClass": "Featherweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Trent Miller",
      "b": "Nick Klein",
      "weightClass": "Middleweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Ramon Taveras",
      "b": "Roman Puga",
      "weightClass": "Featherweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Jamall Emmers",
      "b": "Ramiro Jimenez",
      "weightClass": "Featherweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Anna Melisano",
      "b": "Marina Spasić",
      "weightClass": "Women's Strawweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Ty Miller",
      "b": "Christopher Alvidrez",
      "weightClass": "Welterweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Smilla Sundell",
      "b": "Melissa Mullins",
      "weightClass": "Women's Bantamweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    }
  ],
  "ufc-336-2027-01-30": [
    {
      "a": "Joshua Van",
      "b": "Manel Kape",
      "weightClass": "Flyweight",
      "isTitle": true,
      "isMain": true,
      "section": "",
      "result": ""
    },
    {
      "a": "Carlos Prates",
      "b": "Michael Morales",
      "weightClass": "Interim Welterweight",
      "isTitle": true,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Lance Gibson Jr.",
      "b": "Michael Johnson",
      "weightClass": "Lightweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Tanner Boser",
      "b": "Jose Montanha",
      "weightClass": "Heavyweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Marc-Andre Barriault",
      "b": "Tresean Gore",
      "weightClass": "Middleweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Gable Steveson",
      "b": "Terrance Chatman",
      "weightClass": "Heavyweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Serhiy Sidey",
      "b": "Louis Lee Scott",
      "weightClass": "Bantamweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Cameron Nelson",
      "b": "Sean Clancy Jr.",
      "weightClass": "Welterweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Julien Leblanc",
      "b": "Vlasto Cepo",
      "weightClass": "Middleweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    }
  ],
  "ufc-fight-night-2027-02-06": [
    {
      "a": "Quillan Salkilld",
      "b": "Benoit Saint Denis",
      "weightClass": "Lightweight",
      "isTitle": false,
      "isMain": true,
      "section": "",
      "result": ""
    },
    {
      "a": "Bogdan Guskov",
      "b": "Robert Whittaker",
      "weightClass": "Light Heavyweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Jonathan Micallef",
      "b": "Sam Patterson",
      "weightClass": "Welterweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Marwan Rahiki",
      "b": "JooSang Yoo",
      "weightClass": "Featherweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    },
    {
      "a": "Kaan Ofli",
      "b": "Joanderson Brito",
      "weightClass": "Featherweight",
      "isTitle": false,
      "isMain": false,
      "section": "",
      "result": ""
    }
  ],
  "ufc-fight-night-2027-02-13": [
    {
      "a": "Joe Pyfer",
      "b": "Bo Nickal",
      "weightClass": "Middleweight",
      "isTitle": false,
      "isMain": true,
      "section": "",
      "result": ""
    }
  ]
};

// Hand-entered venues, same keys as above. Used only when the API gives no
// venue for that event. Source: ufcalendar.com schedule pages, 2026-12-05; ufc.com checked 2026-12-06.
export const VENUE_OVERRIDES = {
  "ufc-fight-night-2026-12-05": "The Venue, Riyadh, Saudi Arabia",
  "ufc-335-2026-12-13": "T-Mobile Arena, Las Vegas, NV",
  "ufc-fight-night-2027-01-17": "American Airlines Center, Dallas, TX",
  "ufc-fight-night-2027-01-23": "Meta Apex, Las Vegas, NV",
  "ufc-336-2027-01-30": "Scotiabank Arena, Toronto, Canada",
  "ufc-fight-night-2027-02-06": "Afterpay Arena, Sydney Olympic Park, Australia",
  "ufc-fight-night-2027-02-13": "Rocket Arena, Cleveland, OH",
  "ufc-337-2027-02-20": "Kia Center, Orlando, FL",
  "ufc-fight-night-2027-02-27": "Meta Apex, Las Vegas, NV",
  "ufc-fight-night-2027-03-06": "Meta Apex, Las Vegas, NV",
};
