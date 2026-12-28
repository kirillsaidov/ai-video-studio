// The picture people see on YouTube: a few big words, readable when small. Made with `node video.mjs thumbnail <video>`.
thumbnail(c => {
  P.title(c, { text: 'Video title', size: 220 });
});
