"""Reads a binary glTF 1.0 file: every triangle in world space with its uv and material."""
import json,struct
import numpy as np
from pathlib import Path
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5126:np.float32}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def load(path):
    b=Path(path).read_bytes(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); body=b[20+n:]
    def acc(k):
        a=j['accessors'][k]; v=j['bufferViews'][a['bufferView']]; c=NC[a['type']]; t=np.dtype(CT[a['componentType']])
        o=v.get('byteOffset',0)+a.get('byteOffset',0); s=a.get('byteStride') or t.itemsize*c
        raw=np.frombuffer(body,np.uint8,count=min(len(body)-o,s*(a['count']-1)+t.itemsize*c),offset=o)
        idx=np.arange(a['count'])[:,None]*s+np.arange(t.itemsize*c)
        return raw[idx].copy().view(t).reshape(a['count'],c)
    def mat(nd):
        if 'matrix' in nd: return np.array(nd['matrix'],float).reshape(4,4).T
        m=np.eye(4); x,y,z,w=nd.get('rotation',[0,0,0,1]); 
        R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
        m[:3,:3]=R*np.array(nd.get('scale',[1,1,1])); m[:3,3]=nd.get('translation',[0,0,0]); return m
    out=[]
    def walk(k,M):
        nd=j['nodes'][k]; M=M@mat(nd)
        for mk in nd.get('meshes',[]):
            for p in j['meshes'][mk]['primitives']:
                A=p['attributes']; P=acc(A['POSITION']).astype(float); ix=acc(p['indices'])[:,0].astype(int) if 'indices' in p else np.arange(len(P))
                P=(M@np.c_[P,np.ones(len(P))].T).T[:,:3]; N=acc(A['NORMAL']).astype(float) if 'NORMAL' in A else np.zeros_like(P)
                N=N@np.linalg.inv(M[:3,:3]); uv=acc(A['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in A else np.zeros((len(P),2))
                ix=ix[:len(ix)//3*3].reshape(-1,3); out.append(dict(mesh=j['meshes'][mk].get('name',mk),node=nd.get('name',k),mat=p.get('material'),P=P[ix],N=N[ix],uv=uv[ix]))
        for c in nd.get('children',[]): walk(c,M)
    for k in j['scenes'][j['scene']]['nodes']: walk(k,np.eye(4))
    mats={}
    for k,m in j['materials'].items():
        v=m.get('values') or m.get('extensions',{}).get('KHR_materials_common',{}).get('values',{}); mats[k]=dict(name=m.get('name'),diffuse=v.get('diffuse'),transp=v.get('transparency'))
    imgs={}
    for k,i in j.get('images',{}).items():
        e=i['extensions']['KHR_binary_glTF']; v=j['bufferViews'][e['bufferView']]; imgs[k]=(e['mimeType'],body[v['byteOffset']:v['byteOffset']+v['byteLength']])
    tex={k:t['source'] for k,t in j.get('textures',{}).items()}
    return out,mats,imgs,tex
