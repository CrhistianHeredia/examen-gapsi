import { Router } from 'express';

/** GET /me con los claims del token verificado, sin llamar al servicio Go (AD-8). */
export function createMeRouter() {
  const router = Router();
  router.get('/me', (req, res) => {
    const { uid, name, email, picture } = req.user;
    const user = { uid, name: name ?? '', email: email ?? '' };
    if (picture) user.picture = picture;
    res.json(user);
  });
  return router;
}
