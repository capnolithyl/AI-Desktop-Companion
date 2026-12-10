package dev.capnolithyl.mikan.launcher;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;

final class MikanTheme {
    private MikanTheme(){}
    private static int dp(Context c,float n){return Math.round(n*c.getResources().getDisplayMetrics().density);}
    static boolean house(Context c){return c instanceof HomeActivity&&((HomeActivity)c).houseSceneActive();}
    static GradientDrawable houseSurface(Context c,int radius){
        GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{0xc9472d21,0xb92d201c,0xd1241919});d.setCornerRadius(dp(c,radius));d.setStroke(dp(c,1),0x66d79a61);return d;
    }
    static GradientDrawable houseWood(Context c,int radius){
        GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0xf28b5330,0xf257321f,0xf03b231a,0xf06d4025});
        d.setCornerRadius(dp(c,radius));d.setStroke(dp(c,1),0xbac68b53);return d;
    }
    static GradientDrawable houseInset(Context c,int radius){
        GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0x50201412,0x80201412});d.setCornerRadius(dp(c,radius));return d;
    }
    static GradientDrawable panel(Context c,int radius){
        if(house(c))return houseSurface(c,radius);
        GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{0xf25c3e31,0xf13c2a27,0xed2a2022});d.setCornerRadius(dp(c,radius));d.setStroke(dp(c,1),0xaaa87954);return d;
    }
    static GradientDrawable tile(Context c){
        if(house(c))return houseInset(c,17);
        GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0xf3674937,0xe83e2c29});d.setCornerRadius(dp(c,17));d.setStroke(dp(c,1),0x557e563d);return d;
    }
    static RippleDrawable ripple(Context c,int radius){
        GradientDrawable mask=new GradientDrawable();mask.setColor(0xffffffff);mask.setCornerRadius(dp(c,radius));return new RippleDrawable(ColorStateList.valueOf(0x33ffbf88),null,mask);
    }
}
