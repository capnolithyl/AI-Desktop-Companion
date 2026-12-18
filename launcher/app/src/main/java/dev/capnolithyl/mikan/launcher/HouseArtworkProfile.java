package dev.capnolithyl.mikan.launcher;

/** Normalized mapping for the two approved blank Home illustrations.
 * The extended artwork has extra ceiling/floor and slight generative drift.
 * All existing anchors remain in the original 864×1536 reference coordinates. */
final class HouseArtworkProfile {
    private HouseArtworkProfile(){}
    static boolean isTall(int width,int height){
        if(width<=0||height<=0)return false;
        double ratio=(double)height/width;
        return ratio>=2.16&&ratio<=2.29;
    }
    static float y(float reference,boolean tall){
        if(!tall)return reference/1536f;
        // Calibrated on the 841×1870 extension, expressed at 864×1920.
        // Upper clock/shelves/media offset is ~190 reference pixels;
        // dock and search offset is ~180. Smooth transition between.
        float blend=Math.max(0f,Math.min(1f,(reference-800f)/400f));
        return (reference+190f-10f*blend)/1920f;
    }
}
