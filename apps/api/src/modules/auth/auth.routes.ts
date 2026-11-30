import { Router } from "express";
import { authController } from "./auth.controller.js";
import { requireAuth } from "../../core/middleware/auth.middleware.js";
import { validateSameOrigin } from "../../core/middleware/csrf.middleware.js";

const router: Router = Router();

// Registration & Verification routes
router.post("/register", authController.register);
router.post("/verify-email", authController.verifyEmail);
router.post("/resend-verification", authController.resendVerification);
router.post("/verify-otp", authController.verifyOtp);
router.post("/resend-otp", authController.resendOtp);

// Password recovery routes
router.post("/forgot-password", authController.forgotPassword);
router.post("/reset-password", authController.resetPassword);

// Google OAuth 2.0 route
router.post("/google", authController.google);

// Authentication & Session routes
router.post("/login", authController.login);
router.post("/refresh", validateSameOrigin, authController.refresh);
router.post("/logout", validateSameOrigin, authController.logout);
router.post("/logout-all", requireAuth, validateSameOrigin, authController.logoutAll);

export const authRoutes = router;
