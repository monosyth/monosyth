/**
 * Everything the newsletter says lives here. Edit this file to change the page.
 */

export const newsletter = {
  title: "Happy Holidays",
  subtitle: "from the Newlyweds",
  paragraphs: [
    "What a beautiful year of new beginnings it has been for us! This past spring, we traded the sunshine of Southern California for the evergreen beauty of Seattle and have absolutely fallen in love with the Pacific Northwest. Between the majestic mountains, charming waterfront towns, and endless natural beauty, we are so happy to call this place home. Our door is always open, and we would love to welcome you for a visit!",
    "This summer, after seven wonderful years together, we made it official and eloped in Las Vegas, surrounded by some of our nearest and dearest. We are beyond excited to begin this next chapter of our lives as husbands.",
    "Rather than creating a traditional wedding registry, we’ve chosen to celebrate our marriage by making memories together on a honeymoon through Europe in the upcoming year. For those who wish to commemorate our marriage with a gift, a contribution toward our honeymoon would be warmly appreciated, though never expected. Your love, friendship, and well wishes are gifts enough.",
    "As we reflect on this remarkable year, we are especially grateful for the wonderful people in our lives, both near and far.",
    "Wishing you and yours a magical holiday season and a new year filled with love, happiness, good health, a bit of luck, and beautifully memorable adventures.",
  ],
  signOff: "With all our love,",
  signature: "Dallas & Scott",
  address: {
    heading: "Our New Address",
    lines: ["18344 Wallingford Ave N", "Shoreline, WA 98133"],
  },
  photos: { label: "More wedding photos", href: "/dallas-and-scott" },
};

/**
 * Honeymoon fund. A method with an empty value is left off the page.
 * venmo: username without the @. cashApp: $cashtag without the $. zelle: what people copy into their bank app, how it reads on the page,
 * and optionally the name the sender will see.
 */
export const honeymoonFund = {
  heading: "Honeymoon Fund",
  note: "Never expected, always appreciated. Thank you for helping us make memories in Europe.",
  venmo: "scott-waite",
  cashApp: "monosyth",
  zelle: { value: "6193069155", display: "(619) 306-9155", name: "" },
};
