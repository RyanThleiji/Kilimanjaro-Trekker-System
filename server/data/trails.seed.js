// Starting trail data for Kilimanjaro National Park.
// Distances (km) and durations are typical figures from published route guides and are approximate.
// Please verify them against the park's official information before the final demo.
// Leave a value out (or null) when we do not have a reliable figure.

const INFO = 'https://en.wikipedia.org/wiki/Mount_Kilimanjaro_climbing_routes';

export const seedTrails = [
  {
    name: 'Marangu Route',
    description: 'The oldest and most established route, sometimes called the "Coca-Cola" route. It is the only route with hut accommodation instead of camping, and it climbs and descends on the same trail.',
    difficulty: 'Moderate',
    distance: 72,
    duration: '5-6 days',
    startPoint: 'Marangu Gate',
  },
  {
    name: 'Machame Route',
    description: 'A very popular scenic route, sometimes called the "Whiskey" route. Steeper than Marangu, with camping only. Climbs high and sleeps low, which helps with acclimatization.',
    difficulty: 'Moderate to challenging',
    distance: 62,
    duration: '6-7 days',
    startPoint: 'Machame Gate',
  },
  {
    name: 'Lemosho Route',
    description: 'A scenic route that starts on the western side and crosses the Shira Plateau. Quieter than Machame and well regarded for acclimatization. The start can be hard to reach in the rainy season.',
    difficulty: 'Moderate',
    distance: 70,
    duration: '7-8 days',
    startPoint: 'Lemosho Gate',
  },
  {
    name: 'Rongai Route',
    description: 'The only route that starts on the northern side, near the Kenyan border. Quieter and drier, with gentler slopes, and it descends via the Marangu route.',
    difficulty: 'Moderate',
    distance: 73,
    duration: '6-7 days',
    startPoint: 'Nale Moru',
  },
  {
    name: 'Northern Circuit Route',
    description: 'The newest and longest route. It follows the Lemosho route, then circles the quiet northern slopes. The extra days give the best acclimatization.',
    difficulty: 'Moderate',
    distance: 90,
    duration: '8-9 days',
    startPoint: 'Lemosho Gate',
  },
  {
    name: 'Umbwe Route',
    description: 'The steepest and most direct route from the south. It offers little time to acclimatize and is best for experienced climbers.',
    difficulty: 'Very challenging',
    distance: 53,
    duration: '5-6 days',
    startPoint: 'Umbwe Gate',
  },
  {
    name: 'Shira Route',
    description: 'Starts high on the western Shira Plateau, which makes acclimatization harder, then joins the Lemosho and Machame trails.',
    difficulty: 'Moderate to challenging',
    distance: 56,
    duration: '6-8 days',
    startPoint: 'Shira Gate',
  },
  {
    name: 'Mweka Route',
    description: 'The main descent route for the southern and western routes. It is steep and fast, and is normally used for coming down only.',
    difficulty: 'Moderate (descent only)',
    distance: null,
    duration: '1-2 days (descent)',
    startPoint: 'Mweka Gate',
  },
  {
    name: 'Barafu Route',
    description: 'The summit approach used by Machame, Lemosho, Shira and Umbwe climbers. Steep and tiring, from Barafu Camp up to Stella Point.',
    difficulty: 'Challenging',
    distance: null,
    duration: 'Summit day',
    startPoint: 'Barafu Camp',
  },
  {
    name: 'Western Breach Route',
    description: 'A very steep summit approach through the western breach, reached from the Lemosho, Machame, Shira and Umbwe routes. Access depends on rockfall conditions, so check current trail reports.',
    difficulty: 'Very challenging',
    distance: null,
    duration: 'Summit day',
    startPoint: 'Lava Tower / Arrow Glacier',
  },
].map(trail => ({ ...trail, infoUrl: INFO }));