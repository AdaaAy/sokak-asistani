"""Modelleri yeniden üretir.  pip install ultralytics onnx onnxslim "git+https://github.com/ultralytics/CLIP.git" """
import numpy as np, onnx
from onnx import TensorProto, helper, numpy_helper
from ultralytics import YOLO, YOLOE

SOKAK = ["person", "bicycle", "car", "motorcycle", "bus", "truck", "dog", "cat", "traffic light", "stop sign", "bench", "chair",
         "fire hydrant", "parking meter", "potted plant", "pole", "tree trunk", "trash can", "electric scooter", "traffic cone",
         "barrier", "fence", "stairs", "door", "manhole cover", "curb", "crosswalk", "traffic sign", "bollard", "baby stroller"]


def kucult(kaynak, hedef):
    """Yalnızca kutu çıktısını tut, ağırlıkları yarı duyarlıkta sakla (dosya yarıya iner, hesap yine float32)."""
    ilk = onnx.load(kaynak).graph.output[0].name
    onnx.utils.extract_model(kaynak, hedef, ["images"], [ilk])
    g = onnx.load(hedef); yeni, cast = [], []
    for t in g.graph.initializer:
        if t.data_type == TensorProto.FLOAT and np.prod(t.dims) > 512:
            yeni.append(numpy_helper.from_array(numpy_helper.to_array(t).astype(np.float16), t.name + "_h"))
            cast.append(helper.make_node("Cast", [t.name + "_h"], [t.name], to=TensorProto.FLOAT))
        else:
            yeni.append(t)
    dugum = list(g.graph.node)
    del g.graph.initializer[:], g.graph.node[:]
    g.graph.initializer.extend(yeni); g.graph.node.extend(cast + dugum)
    onnx.checker.check_model(g); onnx.save(g, hedef)


kucult(YOLO("yolo26n.pt").export(format="onnx", imgsz=416, opset=17), "hizli.onnx")
m = YOLOE("yoloe-26s-seg.pt"); m.set_classes(SOKAK, m.get_text_pe(SOKAK)); m.save("sokak.pt")
kucult(YOLO("sokak.pt").export(format="onnx", imgsz=416, opset=17), "kapsamli.onnx")
