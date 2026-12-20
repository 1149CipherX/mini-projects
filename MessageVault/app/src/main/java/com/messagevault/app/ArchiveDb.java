package com.messagevault.app;

import android.content.*;
import android.database.*;
import android.database.sqlite.*;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.*;
import java.text.Normalizer;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import java.util.*;

final class ArchiveDb extends SQLiteOpenHelper {
    static final String PREFS="vault_settings", KEY_ALIAS="messagevault_archive_key";
    private static volatile SecretKey cachedKey;
    ArchiveDb(Context c){super(c,"messagevault.db",null,4);}
    @Override public void onCreate(SQLiteDatabase d){d.execSQL("CREATE TABLE messages (_id INTEGER PRIMARY KEY AUTOINCREMENT, source_key TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, package_enc TEXT NOT NULL, title_enc TEXT NOT NULL, body_enc TEXT NOT NULL, favorite INTEGER NOT NULL DEFAULT 0, content_hash TEXT, progress_hash TEXT)");d.execSQL("CREATE UNIQUE INDEX idx_messages_content_hash ON messages(content_hash) WHERE content_hash IS NOT NULL");d.execSQL("CREATE INDEX idx_messages_progress_hash ON messages(progress_hash) WHERE progress_hash IS NOT NULL");}
    @Override public void onUpgrade(SQLiteDatabase d,int oldVersion,int newVersion){if(oldVersion<2)d.execSQL("ALTER TABLE messages ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0");if(oldVersion<3){d.execSQL("ALTER TABLE messages ADD COLUMN content_hash TEXT");d.execSQL("CREATE UNIQUE INDEX idx_messages_content_hash ON messages(content_hash) WHERE content_hash IS NOT NULL");}if(oldVersion<4){d.execSQL("ALTER TABLE messages ADD COLUMN progress_hash TEXT");d.execSQL("CREATE INDEX idx_messages_progress_hash ON messages(progress_hash) WHERE progress_hash IS NOT NULL");}}
    static SecretKey key() throws Exception {
        SecretKey existing=cachedKey;if(existing!=null)return existing;
        synchronized(ArchiveDb.class){if(cachedKey!=null)return cachedKey;KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);if(ks.containsAlias(KEY_ALIAS)){cachedKey=(SecretKey)ks.getKey(KEY_ALIAS,null);return cachedKey;}KeyGenerator kg=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");kg.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build());cachedKey=kg.generateKey();return cachedKey;}
    }
    static String enc(String plain) throws Exception {Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());byte[] iv=c.getIV(),ciphertext=c.doFinal(plain.getBytes("UTF-8"));byte[] out=new byte[iv.length+ciphertext.length];System.arraycopy(iv,0,out,0,iv.length);System.arraycopy(ciphertext,0,out,iv.length,ciphertext.length);return Base64.encodeToString(out,Base64.NO_WRAP);}
    static String dec(String value) throws Exception {byte[] all=Base64.decode(value,Base64.NO_WRAP);byte[] iv=Arrays.copyOfRange(all,0,12),data=Arrays.copyOfRange(all,12,all.length);Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,iv));return new String(c.doFinal(data),"UTF-8");}
    static String stableKey(String value) throws Exception {byte[] h=MessageDigest.getInstance("SHA-256").digest(value.getBytes("UTF-8"));return Base64.encodeToString(h,Base64.NO_WRAP|Base64.URL_SAFE);}
    static String normalized(String value){return Normalizer.normalize(value==null?"":value,Normalizer.Form.NFC).trim().replaceAll("\\s+"," ").toLowerCase(Locale.ROOT);}
    static String duplicateHash(String packageName,String title,String body,long when) throws Exception {String t=normalized(title),b=normalized(body);if(t.isEmpty()&&b.isEmpty())return null;return stableKey(normalized(packageName)+"\u001f"+t+"\u001f"+b);}
    static String progressHash(String packageName,String title,String body) throws Exception {
        String t=normalized(title),b=normalized(body);
        if(t.isEmpty()&&b.isEmpty())return null;
        boolean progress=b.matches("(?s).*\\d+(?:[.,]\\d+)?\\s*(?:b|kb|mb|gb|tb)\\s*/\\s*s.*")
            || (b.matches("(?s).*\\d{1,3}\\s*%.*")&&b.matches("(?s).*(?:download|fetch|copy|extract|install|update|upload|stream|sync|float).*"))
            || b.matches("(?s).*(?:downloading|fetching|copying|extracting|installing|updating|uploading|syncing).*\\d+(?:[.,]\\d+)?\\s*(?:b|kb|mb|gb|tb).*");
        if(!progress)return null;
        String stripped=b.replaceAll("\\d+(?:[.,]\\d+)?\\s*(?:b|kb|mb|gb|tb)(?:\\s*/\\s*s)?","#")
            .replaceAll("\\d{1,3}\\s*%","#%")
            .replaceAll("\\b\\d+\\s*(?:s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\\b(?:\\s*(?:left|remaining|to go))?","#t")
            .replaceAll("\\s+"," ").trim();
        return stableKey(packageName+"\u001f"+t+"\u001f"+stripped);
    }
    boolean put(String eventKey,String packageName,String title,String body,long when) throws Exception {
        SQLiteDatabase d=getWritableDatabase();
        String duplicate=duplicateHash(packageName,title,body,when);
        String progress=progressHash(packageName,title,body);
        if(progress!=null){
            boolean favorite=false;
            Cursor c=d.query("messages",new String[]{"favorite"},"progress_hash=?",new String[]{progress},null,null,"created_at DESC","1");
            try{if(c.moveToFirst())favorite=c.getInt(0)!=0;}finally{c.close();}
            ContentValues uv=new ContentValues();uv.put("created_at",when);uv.put("title_enc",enc(title));uv.put("body_enc",enc(body));uv.put("progress_hash",progress);if(favorite)uv.put("favorite",1);
            if(d.update("messages",uv,"progress_hash=?",new String[]{progress})>0)return false;
        }
        ContentValues v=new ContentValues();v.put("source_key",eventKey);v.put("created_at",when);v.put("package_enc",enc(packageName));v.put("title_enc",enc(title));v.put("body_enc",enc(body));if(duplicate==null)v.putNull("content_hash");else v.put("content_hash",duplicate);if(progress==null)v.putNull("progress_hash");else v.put("progress_hash",progress);
        return d.insertWithOnConflict("messages",null,v,SQLiteDatabase.CONFLICT_IGNORE)!=-1;
    }
    ArrayList<Entry> all() throws Exception {
        ArrayList<Entry> out=new ArrayList<>();ArrayList<String> legacyDuplicates=new ArrayList<>(),favoriteKeepers=new ArrayList<>();HashMap<String,Entry> seenContent=new HashMap<>(),seenProgress=new HashMap<>();HashMap<String,String> contentBackfill=new HashMap<>(),progressBackfill=new HashMap<>();
        Cursor c=getReadableDatabase().query("messages",new String[]{"source_key","created_at","package_enc","title_enc","body_enc","favorite","content_hash","progress_hash"},null,null,null,null,"created_at DESC","5000");
        try{while(c.moveToNext()){
            Entry e=new Entry();e.key=c.getString(0);e.when=c.getLong(1);e.pkg=dec(c.getString(2));e.title=dec(c.getString(3));e.body=dec(c.getString(4));e.favorite=c.getInt(5)!=0;
            String hash=c.isNull(6)?duplicateHash(e.pkg,e.title,e.body,e.when):c.getString(6);
            String progress=c.isNull(7)?progressHash(e.pkg,e.title,e.body):c.getString(7);
            Entry keeper=hash==null?null:seenContent.get(hash);
            if(keeper!=null){if(e.favorite&&!keeper.favorite){keeper.favorite=true;favoriteKeepers.add(keeper.key);}if(c.isNull(6))legacyDuplicates.add(e.key);continue;}
            Entry progressKeeper=progress==null?null:seenProgress.get(progress);
            if(progressKeeper!=null){if(e.favorite&&!progressKeeper.favorite){progressKeeper.favorite=true;favoriteKeepers.add(progressKeeper.key);}legacyDuplicates.add(e.key);continue;}
            if(hash!=null){seenContent.put(hash,e);if(c.isNull(6))contentBackfill.put(e.key,hash);}
            if(progress!=null){seenProgress.put(progress,e);if(c.isNull(7))progressBackfill.put(e.key,progress);}
            out.add(e);
        }}finally{c.close();}
        if(!legacyDuplicates.isEmpty()||!favoriteKeepers.isEmpty()||!contentBackfill.isEmpty()||!progressBackfill.isEmpty()){
            SQLiteDatabase writable=getWritableDatabase();writable.beginTransaction();
            try{
                for(String key:legacyDuplicates)writable.delete("messages","source_key=?",new String[]{key});
                ContentValues favorite=new ContentValues();favorite.put("favorite",1);for(String key:favoriteKeepers)writable.update("messages",favorite,"source_key=?",new String[]{key});
                ContentValues cv=new ContentValues();
                for(Map.Entry<String,String> en:contentBackfill.entrySet()){cv.clear();cv.put("content_hash",en.getValue());try{writable.update("messages",cv,"source_key=?",new String[]{en.getKey()});}catch(Exception ignored){}}
                for(Map.Entry<String,String> en:progressBackfill.entrySet()){cv.clear();cv.put("progress_hash",en.getValue());try{writable.update("messages",cv,"source_key=?",new String[]{en.getKey()});}catch(Exception ignored){}}
                writable.setTransactionSuccessful();
            }finally{writable.endTransaction();}
        }
        return out;
    }
    void setFavorite(String key,boolean value){ContentValues v=new ContentValues();v.put("favorite",value?1:0);getWritableDatabase().update("messages",v,"source_key=?",new String[]{key});}
    void deleteOne(String key){getWritableDatabase().delete("messages","source_key=?",new String[]{key});}
    HashSet<String> allKeys(){HashSet<String> keys=new HashSet<>();Cursor c=getReadableDatabase().query("messages",new String[]{"source_key"},null,null,null,null,null);try{while(c.moveToNext())keys.add(c.getString(0));}finally{c.close();}return keys;}
    void deleteKeys(Collection<String> keys){if(keys==null||keys.isEmpty())return;SQLiteDatabase writable=getWritableDatabase();writable.beginTransaction();try{SQLiteStatement statement=writable.compileStatement("DELETE FROM messages WHERE source_key=?");try{for(String key:keys){statement.bindString(1,key);statement.executeUpdateDelete();statement.clearBindings();}}finally{statement.close();}writable.setTransactionSuccessful();}finally{writable.endTransaction();}}
    int count(){Cursor c=getReadableDatabase().rawQuery("SELECT COUNT(*) FROM messages",null);try{return c.moveToFirst()?c.getInt(0):0;}finally{c.close();}}
    void clear(){getWritableDatabase().delete("messages",null,null);}
    static class Entry {String key;long when;String pkg,title,body;boolean favorite;}
}
