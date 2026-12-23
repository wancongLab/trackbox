import { useEffect, useState } from "react";
import type { Song } from "../types";
import { getSongArtwork, type SongArtwork } from "./netease";

const EMPTY_ARTWORK: SongArtwork = {
  artistAvatar: null,
  albumCoverUrl: null,
  artistId: null,
  albumId: null,
};

interface ArtworkState extends SongArtwork {
  songId: string | null;
}

/**
 * Load artist avatar + album cover for a selected song. The song id is part
 * of the state so a render that lands between selecting a new song and the
 * effect running can never paint the previous song's artwork on it.
 */
export function useSongArtwork(song: Song | null): SongArtwork {
  const songId = song?.source?.neteaseSongId ?? null;
  const [state, setState] = useState<ArtworkState>({
    songId: null,
    ...EMPTY_ARTWORK,
  });

  useEffect(() => {
    let cancelled = false;
    setState({ songId, ...EMPTY_ARTWORK });
    if (!songId) return;
    getSongArtwork(songId)
      .then((artwork) => {
        if (!cancelled) setState({ songId, ...artwork });
      })
      .catch(() => {
        // Artwork is optional enrichment; failure leaves text labels intact.
      });
    return () => {
      cancelled = true;
    };
  }, [songId]);

  return state.songId === songId && songId ? state : EMPTY_ARTWORK;
}
