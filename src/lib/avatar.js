// Profile photos: resized in the browser, stored in the "avatars" bucket under
// the user's own folder (only the owner can write there), path kept in profiles.
import { supabase } from './supabase.js';

export function avatarUrl(path) {
  if (!path) return null;
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}

async function resize(file, max = 800) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = Object.assign(document.createElement('canvas'), {
    width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale),
  });
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise(res => canvas.toBlob(res, 'image/webp', 0.85));
}

export async function uploadAvatar(userId, file, oldPath) {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file.');
  const blob = await resize(file);
  const path = `${userId}/avatar-${Date.now()}.webp`;
  const { error } = await supabase.storage.from('avatars').upload(path, blob, { contentType: 'image/webp' });
  if (error) throw error;
  const { error: e2 } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', userId);
  if (e2) throw e2;
  if (oldPath) supabase.storage.from('avatars').remove([oldPath]).then(() => {});
  return path;
}

export async function removeAvatar(userId, oldPath) {
  await supabase.from('profiles').update({ avatar_path: null }).eq('id', userId);
  if (oldPath) await supabase.storage.from('avatars').remove([oldPath]);
}
