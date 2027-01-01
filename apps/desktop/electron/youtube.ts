export interface Video { id: string; title: string }

/** Videos of a YouTube results page, best match first. */
export const videosIn = (html: string): Video[] => {
  const found = new Map<string, Video>();
  for (const m of html.matchAll(/"videoRenderer":\{"videoId":"([\w-]{11})"[\s\S]{0,4000}?"title":\{"runs":\[\{"text":("(?:[^"\\]|\\.)*")/g)) {
    if (!found.has(m[1])) found.set(m[1], { id: m[1], title: JSON.parse(m[2]) });
  }
  return [...found.values()];
};

export const findVideos = async (words: string): Promise<Video[]> => {
  const answer = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(words)}`, {
    // Without this cookie some countries get a consent page in place of the results.
    headers: { 'Accept-Language': 'uz,ru;q=0.8,en;q=0.7', Cookie: 'SOCS=CAI' }, signal: AbortSignal.timeout(12_000),
  });
  return videosIn(await answer.text());
};
