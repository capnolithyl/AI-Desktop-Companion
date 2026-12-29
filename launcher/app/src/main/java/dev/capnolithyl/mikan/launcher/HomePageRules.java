package dev.capnolithyl.mikan.launcher;

final class HomePageRules {
    static boolean entranceUp(float dx,float dy,int threshold){return dy<-threshold&&-dy>Math.abs(dx)*1.35f;}
    static boolean horizontal(float dx,float dy,int slop){
        return Math.abs(dx)>slop*1.5f&&Math.abs(dx)>Math.abs(dy)*1.35f;
    }
    static float dragOffset(float dx,int width,boolean available){
        float limit=Math.max(0,width)*(available?.24f:.09f);
        return Math.copySign(Math.min(limit,Math.abs(dx)*(available?.48f:.22f)),dx);
    }
    // Progress measured from the common edge of the two cube faces.
    static float cubeProgress(float offset,int distance,int direction){
        if(distance<=0||!Float.isFinite(offset))return 0;
        return Math.max(0,Math.min(.95f,-direction*offset/distance));
    }
    static float cubeAngle(float progress,int direction,boolean vertical,boolean incoming){
        float position=incoming?1-progress:-progress;
        return 90f*direction*position*(vertical?-1:1);
    }
    static float cubeOffset(float progress,int distance,int direction,boolean incoming){
        return direction*distance*(incoming?1-progress:-progress);
    }
    static int targetDirection(float dx,int width,int min){
        float threshold=Math.max(min,width*.18f);
        return Math.abs(dx)>=threshold?(dx<0?1:-1):0;
    }
}

