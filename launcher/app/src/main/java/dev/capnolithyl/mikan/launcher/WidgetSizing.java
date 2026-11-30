package dev.capnolithyl.mikan.launcher;

/** Fixed grid geometry: content never participates in row sizing. */
final class WidgetSizing {
    static final int PAGE_ROWS=8;
    static int edge(int row,int viewportHeight){
        return (int)((long)Math.max(0,row)*Math.max(PAGE_ROWS,viewportHeight)/PAGE_ROWS);
    }
    static int height(int row,int span,int viewportHeight){
        return edge(row+span,viewportHeight)-edge(row,viewportHeight);
    }
    static boolean adaptive(String key){return "widget:chatGptPage".equals(key)||"widget:feastPage".equals(key)||"widget:cinemaPage".equals(key)||"widget:beholderPage".equals(key);}
}
