import type { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { syncFirebaseUser } from '../db/queries.ts';
import { hasEffectivePermission, type AppUser, type UserPermissions } from '../shared/types.ts';

export interface AuthRequest extends Request {
  appUser?: AppUser;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'رمز التحقق مفقود.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email) {
      res.status(401).json({ error: 'الحساب لا يحتوي على بريد إلكتروني صالح.' });
      return;
    }

    const appUser = await syncFirebaseUser({
      uid: decoded.uid,
      email: decoded.email,
      displayName: decoded.name ?? null,
      avatarUrl: decoded.picture ?? null,
    });

    req.appUser = appUser;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'جلسة الدخول غير صالحة أو منتهية الصلاحية.' });
  }
};

export const requireActiveUser = (req: AuthRequest, res: Response, next: NextFunction): void => {
  if (!req.appUser) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة.' });
    return;
  }
  if (!req.appUser.isActive) {
    res.status(403).json({
      error: 'حسابك بانتظار موافقة المدير أو تم إيقافه مؤقتاً. تواصل مع مدير النظام.',
    });
    return;
  }
  next();
};

export const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction): void => {
  if (!req.appUser || !req.appUser.isActive || req.appUser.role !== 'admin') {
    res.status(403).json({ error: 'هذه العملية متاحة للمدير فقط.' });
    return;
  }
  next();
};

export const requirePermission = (perm: keyof UserPermissions) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!hasEffectivePermission(req.appUser, perm)) {
      res.status(403).json({ error: 'ليس لديك صلاحية تنفيذ هذه العملية.' });
      return;
    }
    next();
  };
};
