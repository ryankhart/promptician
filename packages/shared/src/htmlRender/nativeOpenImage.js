import { listenForImages } from "./openImage.js";

listenForImages(
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- React Native accepts a single serialized message.
  (message) => window.ReactNativeWebView.postMessage(JSON.stringify(message)),
  true,
);
