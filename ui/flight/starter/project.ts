export const project=`; Sterling's First Flight
config_version=5

[application]
config/name="Sterling's First Flight"
run/main_scene="res://island.tscn"
config/features=PackedStringArray("4.7", "GL Compatibility")
boot_splash/bg_color=Color(0.028, 0.052, 0.086, 1)
boot_splash/show_image=false

[display]
window/size/viewport_width=1600
window/size/viewport_height=900
window/size/window_width_override=1280
window/size/window_height_override=720
window/stretch/mode="canvas_items"
window/stretch/aspect="keep"

[rendering]
renderer/rendering_method="gl_compatibility"
renderer/rendering_method.mobile="gl_compatibility"
textures/default_filters/use_nearest_mipmap_filter=false

[audio]
driver/mix_rate=44100
`;
export const scene=`[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://scripts/island.gd" id="1"]

[node name="Bellwake" type="Node2D"]
script = ExtResource("1")
`;
