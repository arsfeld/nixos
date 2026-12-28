/** The image gallery and the stream player App mounts once, for any card on any page or in
 * the assistant's panel to open. */
class Media {
  images = $state.raw<string[]>([]);
  /** The release to stream; a new object each time, so the same one can be opened again. */
  stream = $state.raw<{ id: number } | null>(null);

  gallery = (images: string[]) => {
    this.images = images;
  };
  play = (id: number) => {
    this.stream = { id };
  };
}

export const media = new Media();
