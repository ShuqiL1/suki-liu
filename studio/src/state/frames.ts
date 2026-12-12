/**
 * A way for code outside the canvas (controllers, interface) to ask for a frame. While
 * the book or the resume is being read the canvas renders only on demand, so a request
 * to close must wake it. Registered by the scene.
 */
export const frames = {
  kick: () => {},
}
