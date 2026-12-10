package dev.capnolithyl.mikan.launcher;

import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.Shader;
import android.graphics.drawable.Drawable;

/** Small static lantern light with a transparent halo; no animation or timers. */
final class HouseNotificationLight extends Drawable {
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private int opacity=255;
    @Override protected void onBoundsChange(Rect bounds){
        super.onBoundsChange(bounds);
        float r=Math.min(bounds.width(),bounds.height())*.5f;
        if(r<=0){paint.setShader(null);return;}
        paint.setShader(new RadialGradient(bounds.exactCenterX(),bounds.exactCenterY(),r,
            new int[]{0xfffff1c2,0xffffcf78,0xffffa33e,0x55ff9a30,0x00ff9a30},
            new float[]{0f,.25f,.4f,.63f,1f},Shader.TileMode.CLAMP));
    }
    @Override public void draw(Canvas canvas){
        Rect b=getBounds();float r=Math.min(b.width(),b.height())*.5f;
        if(r<=0)return;paint.setAlpha(opacity);canvas.drawCircle(b.exactCenterX(),b.exactCenterY(),r,paint);
    }
    @Override public void setAlpha(int alpha){opacity=alpha;invalidateSelf();}
    @Override public void setColorFilter(ColorFilter filter){paint.setColorFilter(filter);invalidateSelf();}
    @Override public int getOpacity(){return PixelFormat.TRANSLUCENT;}
}
